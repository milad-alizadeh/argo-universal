import android.content.Context
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.node.RootForTest
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.facebook.react.bridge.DynamicFromObject
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.sharedobjects.SharedObjectId
import expo.modules.kotlin.types.JSTypeConverterProvider
import expo.modules.kotlin.viewevent.ViewEvent
import expo.modules.kotlin.views.AnyViewProp
import expo.modules.kotlin.views.ShadowNodeProxy
import expo.modules.kotlin.views.ViewManagerDefinition
import expo.modules.ui.ExpoUIModule
import expo.modules.ui.state.ObservableState
import java.lang.ref.WeakReference
import org.json.JSONArray
import org.json.JSONObject

/*
 * Mounts a React tree of Expo UI views as the installed Expo UI Kotlin views.
 * ExpoUIModule's own definition creates each view and converts each prop.
 * Host substitutes: no JSI, no ReactContext, no Fabric mounting layer. The
 * AppContext is allocated without its constructor and events go to a queue.
 */
object ComposeTree {
    private class Node(val name: String, val view: View, var props: Map<String, String>, var children: List<Int>) {
        var views: List<View> = emptyList()
    }

    private class Owner : LifecycleOwner, SavedStateRegistryOwner {
        private val registry = LifecycleRegistry.createUnsafe(this)
        private val controller = SavedStateRegistryController.create(this)
        override val lifecycle get() = registry
        override val savedStateRegistry get() = controller.savedStateRegistry

        init {
            controller.performAttach()
            controller.performRestore(null)
            registry.addObserver(androidx.lifecycle.LifecycleEventObserver { _, event ->
                System.err.println("source Compose lifecycle $event")
            })
            registry.currentState = Lifecycle.State.RESUMED
        }
    }

    private object Containers : JSTypeConverterProvider.ContainerProvider {
        override fun createMap(): WritableMap = JavaOnlyMap()
        override fun createArray(): WritableArray = JavaOnlyArray()
    }

    private lateinit var app: AppContext
    private lateinit var definitions: Map<String, ViewManagerDefinition>
    private val nodes = HashMap<Int, Node>()
    private val tags = HashMap<View, Int>()
    private val events = JSONArray()
    private val sizes = HashMap<Int, List<Double?>>()

    // A state JavaScript made with useNativeState: the writes it sent so far, and the value it last knew.
    private class Shared(val state: ObservableState, var writes: Int, var known: Any?)
    private val shared = HashMap<Int, Shared>()

    private fun plain(value: Any?): Any? = when (value) {
        JSONObject.NULL -> null
        is JSONObject -> value.keys().asSequence().associateWith { plain(value.get(it)) }
        is JSONArray -> (0 until value.length()).map { plain(value.get(it)) }
        else -> value
    }

    // Expo's own registry turns a prop's id into the shared object. JSI is what registers one on a device.
    private fun share(states: JSONArray) {
        @Suppress("UNCHECKED_CAST")
        val pairs = internal(internal(app.runtime, "getSharedObjectRegistry")!!, "getPairs") as MutableMap<SharedObjectId, Any>
        val listed = HashSet<Int>()
        for (index in 0 until states.length()) {
            val (id, writes) = states.getJSONArray(index).let { it.getInt(0) to it.getInt(1) }
            val value = plain(states.getJSONArray(index).get(2))
            listed.add(id)
            val old = shared[id]
            if (old == null) {
                val state = ObservableState(value)
                shared[id] = Shared(state, writes, value)
                pairs[SharedObjectId(id)] = Pair(state, null)
                System.err.println("source ObservableState $id")
            } else if (old.writes < writes) {
                old.writes = writes
                old.known = value
                old.state.value = value
            }
        }
        for (id in shared.keys - listed) {
            shared.remove(id)
            pairs.remove(SharedObjectId(id))
        }
    }

    // What views wrote reaches JavaScript before the event that may read it.
    private fun report() {
        for ((id, entry) in shared) {
            val value = entry.state.value
            if (value == entry.known) continue
            entry.known = value
            events.put(JSONObject().put("tag", 0).put("name", "onSharedState").put("body", JSONObject().put("id", id).put("value", json(value))))
        }
    }

    private fun field(target: Any, name: String, value: Any?) {
        var type: Class<*>? = target.javaClass
        while (type != null) {
            try {
                val field = type.getDeclaredField(name)
                field.isAccessible = true
                field.set(target, value)
                return
            } catch (_: NoSuchFieldException) {
                type = type.superclass
            }
        }
        error("Missing field $name")
    }

    // Kotlin suffixes an internal getter with its module name.
    private fun internal(target: Any, name: String): Any? =
        target.javaClass.methods.first { (it.name == name || it.name.startsWith("$name$")) && it.parameterCount == 0 }.invoke(target)

    private lateinit var owner: Owner

    @JvmStatic
    fun visible(visible: Boolean): String {
        val registry = owner.lifecycle
        check(registry.currentState == if (visible) Lifecycle.State.CREATED else Lifecycle.State.RESUMED)
        registry.currentState = if (visible) Lifecycle.State.RESUMED else Lifecycle.State.CREATED
        return registry.currentState.name
    }

    @JvmStatic
    fun start(root: ViewGroup) {
        check(!::app.isInitialized)
        val unsafe = sun.misc.Unsafe::class.java.getDeclaredField("theUnsafe").apply { isAccessible = true }.get(null) as sun.misc.Unsafe
        app = unsafe.allocateInstance(AppContext::class.java) as AppContext
        field(app, "runtime", expo.modules.kotlin.runtime.MainRuntime(app, WeakReference(null)))
        val module = ExpoUIModule()
        field(module, "_appContextHolder", WeakReference(app))
        // The module's OnCreate needs a ReactContext. Its views only ask the registry for the image loader.
        val modules = expo.modules.kotlin.ModuleRegistry(WeakReference(app))
        field(app, "registry", modules)
        modules.register(module, null)
        field(module, "imageLoader", expo.modules.ui.graphics.ImageLoader(root.context, okhttp3.OkHttpClient()))
        @Suppress("UNCHECKED_CAST")
        definitions = internal(module.definition(), "getViewManagerDefinitions") as Map<String, ViewManagerDefinition>
        ViewEvent.sink = ::receive
        ShadowNodeProxy.sink = { view, width, height -> tags[view]?.let { sizes[it] = listOf(width, height) } }
        owner = Owner()
        root.setViewTreeLifecycleOwner(owner)
        root.setViewTreeSavedStateRegistryOwner(owner)
        System.err.println("source ExpoUIModule views " + definitions.size)
    }

    private fun receive(view: View, name: String, arg: Any?) {
        val tag = tags[view] ?: return
        report()
        // Mirrors ViewEvent.convertEventBody, with Java containers in place of JNI ones.
        val body = when (val converted = JSTypeConverterProvider.convertToJSValue(arg, Containers, false)) {
            is Unit, null -> null
            is ReadableMap -> json(converted)
            else -> JSONObject().put("payload", json(converted))
        }
        events.put(JSONObject().put("tag", tag).put("name", name).put("body", body ?: JSONObject.NULL))
        System.err.println("source Expo ViewEvent $name $tag")
    }

    private fun json(value: Any?): Any = when (value) {
        null -> JSONObject.NULL
        is ReadableMap -> JSONObject().also { for ((key, item) in value.toHashMap()) it.put(key, json(item)) }
        is ReadableArray -> JSONArray().also { for (item in value.toArrayList()) it.put(json(item)) }
        is Map<*, *> -> JSONObject().also { for ((key, item) in value) it.put(key as String, json(item)) }
        is List<*> -> JSONArray().also { for (item in value) it.put(json(item)) }
        else -> value
    }

    private fun bridge(value: Any?): Any? = when (value) {
        is JSONObject -> JavaOnlyMap().also { map ->
            for (key in value.keys()) when (val item = bridge(value.get(key))) {
                null -> map.putNull(key)
                is Boolean -> map.putBoolean(key, item)
                is Number -> map.putDouble(key, item.toDouble())
                is String -> map.putString(key, item)
                is ReadableMap -> map.putMap(key, item)
                is ReadableArray -> map.putArray(key, item)
                else -> error("Unsupported prop value")
            }
        }
        is JSONArray -> JavaOnlyArray().also { list ->
            for (index in 0 until value.length()) when (val item = bridge(value.get(index))) {
                null -> list.pushNull()
                is Boolean -> list.pushBoolean(item)
                is Number -> list.pushDouble(item.toDouble())
                is String -> list.pushString(item)
                is ReadableMap -> list.pushMap(item)
                is ReadableArray -> list.pushArray(item)
                else -> error("Unsupported prop value")
            }
        }
        JSONObject.NULL -> null
        // React Native delivers every number as a double.
        is Number -> value.toDouble()
        else -> value
    }

    private fun strings(props: JSONObject) = props.keys().asSequence().associateWith { props.get(it).toString() }

    private fun apply(name: String, view: View, props: JSONObject, before: Map<String, String>) {
        val definition = definitions.getValue(name)
        @Suppress("UNCHECKED_CAST")
        val table = internal(definition, "getProps") as Map<String, AnyViewProp>
        var changed = false
        for (key in props.keys()) {
            if (before[key] == props.get(key).toString()) continue
            val prop = table[key] ?: error("Expo UI $name has no prop $key")
            prop.set(DynamicFromObject(bridge(props.get(key))), view, app)
            changed = true
        }
        if (changed) definition.onViewDidUpdateProps?.invoke(view)
    }

    private fun forget(tag: Int) {
        val node = nodes.remove(tag) ?: return
        tags.remove(node.view)
        sizes.remove(tag)
        node.children.forEach(::forget)
    }

    // A node is [view name, React tag, props, children].
    private fun reconcile(context: Context, json: JSONArray): Node {
        val name = json.getString(0)
        val tag = json.getInt(1)
        val props = json.getJSONObject(2)
        (props.remove("sharedStates") as JSONArray?)?.let(::share)
        val children = json.getJSONArray(3)
        var node = nodes[tag]
        if (node != null && (node.name != name || !props.keys().asSequence().toSet().containsAll(node.props.keys))) {
            forget(tag)
            node = null
        }
        if (node == null) {
            val definition = definitions[name] ?: error("Expo UI has no view $name")
            node = Node(name, definition.createView(context, app), emptyMap(), emptyList())
            nodes[tag] = node
            tags[node.view] = tag
        }
        apply(name, node.view, props, node.props)
        node.props = strings(props)
        val wanted = (0 until children.length()).map { reconcile(context, children.getJSONArray(it)) }
        val order = (0 until children.length()).map { children.getJSONArray(it).getInt(1) }
        // A child that lost a prop has a new view under its old tag.
        val views = wanted.map { it.view }
        if (order != node.children || views != node.views) {
            val group = node.view as ViewGroup
            for (old in node.views) if (old.parent === group) group.removeView(old)
            node.children.filterNot(order::contains).forEach(::forget)
            for (child in wanted) {
                (child.view.parent as? ViewGroup)?.removeView(child.view)
                group.addView(child.view)
            }
            node.children = order
            node.views = views
        }
        return node
    }

    /** Mounts or updates one Host for a parent that places it. Returns the Host's view. */
    @JvmStatic
    fun host(context: Context, tree: String): View = reconcile(context, JSONArray(tree)).view

    @JvmStatic
    fun drop(tag: Int) = forget(tag)

    /** The width and height in dp a Host takes from its content, each null when its style decides. Null before it reports. */
    @JvmStatic
    fun contentSize(tag: Int): List<Double?>? = sizes[tag]

    /** Mounts or updates the tree under the parent. Returns the root view. */
    @JvmStatic
    fun mount(parent: ViewGroup, tree: String): View {
        val root = reconcile(parent.context, JSONArray(tree)).view
        if (root.parent !== parent) {
            parent.removeAllViews()
            parent.addView(root, ViewGroup.LayoutParams(-1, -1))
        }
        return root
    }

    private fun roots(view: View, found: MutableList<RootForTest>) {
        if (view is RootForTest) found.add(view)
        if (view is ViewGroup) for (index in 0 until view.childCount) roots(view.getChildAt(index), found)
    }

    /** Compose's own merged semantics: each node that takes a click, with its text, state and pixel bounds. */
    @JvmStatic
    fun targets(root: ViewGroup, left: Int, top: Int): String {
        val owners = ArrayList<RootForTest>().also { roots(root, it) }
        val list = JSONArray()
        for (owner in owners) for (node in owner.semanticsOwner.getAllSemanticsNodes(mergingEnabled = true)) {
            val staticLabel = node.config.getOrNull(SemanticsActions.OnClick) == null
            if (staticLabel && (System.getenv("PROBE_COMPOSE_LABELS") != "1" ||
                node.config.getOrNull(SemanticsProperties.Text).isNullOrEmpty())) continue
            // Screen pixels: the window's place, then the Compose root's place in its window.
            var x = left
            var y = top
            var view: View? = owner as View
            while (view != null) {
                x += view.left - view.scrollX
                y += view.top - view.scrollY
                view = view.parent as? View
            }
            val bounds = node.boundsInRoot.translate(x.toFloat(), y.toFloat())
            // A text field is named by its description; its placeholder goes once it holds text.
            val typed = node.config.getOrNull(SemanticsProperties.EditableText)?.text
            val texts = if (typed == null) node.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList()
            else listOf(node.config.getOrNull(SemanticsProperties.ContentDescription)?.firstOrNull() ?: "Text", typed)
            val state = if (typed == null) node.config.getOrNull(SemanticsProperties.ToggleableState)?.toString() ?: ""
            else if (node.config.getOrNull(SemanticsProperties.Focused) == true) "Focused" else ""
            list.put(
                JSONObject()
                    .put("texts", JSONArray(texts))
                    .put("tag", node.id)
                    .put("role", if (staticLabel) "Label" else if (typed != null) "Input" else node.config.getOrNull(SemanticsProperties.Role)?.toString() ?: "")
                    .put("state", state)
                    .put("selected", node.config.getOrNull(SemanticsProperties.Selected) ?: JSONObject.NULL)
                    .put("enabled", node.config.getOrNull(SemanticsProperties.Disabled) == null)
                    .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom).map { it.toInt() }))
            )
        }
        return list.toString()
    }

    @JvmStatic
    fun hasViewEvents(): Boolean = events.length() != 0

    /** The queued events, one per record, for a host without a JSON parser: tag, name and JSON body. */
    @JvmStatic
    fun drainLines(): String {
        report()
        val lines = (0 until events.length()).map { events.getJSONObject(it) }
            .joinToString("\u001e") { "${it.getInt("tag")} ${it.getString("name")} ${it.get("body")}" }
        while (events.length() > 0) events.remove(0)
        return lines
    }

    @JvmStatic
    fun drain(): String {
        val text = events.toString()
        while (events.length() > 0) events.remove(0)
        return text
    }

    /** ExpoUIModule.getMaterialColors for a seed, through Expo UI's own palette code. */
    @JvmStatic
    fun colors(seed: String, dark: Boolean): String {
        val type = Class.forName("expo.modules.ui.colors.MaterialColorsKt")
        val scheme = type.getDeclaredMethod("seedColorScheme", Int::class.java, Boolean::class.java)
            .apply { isAccessible = true }.invoke(null, android.graphics.Color.parseColor(seed), dark)
        val tokens = type.declaredMethods.first { it.name == "toTokenMap" }.apply { isAccessible = true }.invoke(null, scheme)
        return JSONObject(tokens as Map<*, *>).toString()
    }
}
