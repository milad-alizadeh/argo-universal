// The Android phone: Argo's own Activity on the Android framework that Layoutlib runs, in one
// JVM. It starts the app's JS, mounts each frame the JS commits, and obeys the agent's orders:
// one JSON object a line on stdin, one answer a line on stdout (../../protocol.mts).
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.widget.FrameLayout
import app.argo.dev.MainActivity
import com.android.ide.common.rendering.api.RenderParams
import com.facebook.react.ArgoApplication
import com.facebook.react.bridge.ReactMarker
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.PrintStream
import java.net.URLClassLoader
import java.nio.ByteBuffer
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.function.UnaryOperator
import kotlin.concurrent.thread
import kotlin.system.exitProcess
import org.json.JSONArray
import org.json.JSONObject

internal class ArgoHost(params: RenderParams) : LayoutHost(params) {
    /** What fills the Activity's window: the Compose and React views. */
    interface Content {
        fun attach(window: GuestWindow<MainActivity>)

        @Throws(Exception::class)
        fun command(line: String): String
    }

    private sealed interface Message
    private class Order(val json: JSONObject) : Message
    private class Frame(val lines: List<String>) : Message
    private object AgentClosed : Message
    private object JsClosed : Message

    private class Wait(val after: Int, val deadline: Long)

    // Made in `prepare`, in the order ActivityThread makes them: Layoutlib's session resets the
    // clock that the content then takes over.
    private lateinit var activity: MainActivity
    private lateinit var application: ArgoApplication
    private lateinit var content: Content
    private val state = stateHost()
    private val inbox = LinkedBlockingQueue<Message>()
    private lateinit var window: GuestWindow<MainActivity>
    private lateinit var js: BufferedWriter
    private var style: String? = null
    private var frames = 0
    private var waiting: Wait? = null

    /** Makes the Activity as ActivityThread would, short of launching it. */
    private fun prepare() {
        val result = init(5000)
        check(result.isSuccess) { result.errorMessage ?: "Layoutlib session failed" }
        context.setBridgeInflater(android.view.BridgeInflater(context, context.layoutlibCallback))
        val current = Internals.field("android.app.ActivityThread#sCurrentActivityThread")
        check(current.get(null) == null) { "ActivityThread already present" }
        current.set(null, Internals.create("android.app.ActivityThread#<init>"))
        activity = MainActivity()
        val description = ActivityInfo()
        description.name = activity.javaClass.name
        description.packageName = activity.javaClass.packageName
        description.applicationInfo = context.applicationInfo
        Internals.field("android.app.Activity#mActivityInfo").set(activity, description)
        application = ArgoApplication()
        content = Class.forName("ActivityContent").getDeclaredConstructor().newInstance() as Content
    }

    private fun launch(): String {
        activity.intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val delegate = activity.hostDelegate()
        check(delegate.getLaunchOptions() == null) { "Unexpected root props" }
        window = GuestWindow(activity, FrameLayout(context), application, true)
        // Expo's splash screen holds the first draw back until the app has something to show.
        check(window.task.created && window.decor.viewTreeObserver.dispatchOnPreDraw()) { "Expected Expo splash to veto pre-draw" }
        System.err.println("source Expo splash blocked")
        content.attach(window)
        val component = activity.mainComponentName
        System.err.println("source Argo Activity ${activity.javaClass.name} ${delegate.javaClass.name} $component")
        return component
    }

    /** The light or dark style, as Android's own Appearance module reports the change. */
    private fun appearance(kind: String, value: String): String {
        val reply = state.apply("$kind $value")
        val (scheme, event) = reply.split(" ").also { check(it.size == 2) { "missing Android appearance" } }
        check(scheme == "light" || scheme == "dark") { "invalid Android appearance" }
        check((scheme != style).toString() == event) { "Android appearance callback mismatch" }
        style = scheme
        return reply
    }

    /** Starts the app's JS and reads what it commits: lines up to `end` are one message. */
    private fun startJs(options: String, initial: String, scheme: String) {
        val builder = ProcessBuilder("node", "--max-semi-space-size=1", "bridge.mjs", "--pair")
        builder.environment().putAll(
            mapOf(
                "PROBE_ACTIVITY_OPTIONS" to options,
                "PROBE_INITIAL_MOTION" to "false",
                "PROBE_INITIAL_URL" to "",
                "PROBE_INITIAL_SCHEME" to scheme,
                "PROBE_INITIAL_STATE" to initial,
            ),
        )
        builder.redirectError(ProcessBuilder.Redirect.INHERIT)
        val process = builder.start()
        Runtime.getRuntime().addShutdownHook(Thread { process.destroy() })
        js = process.outputStream.bufferedWriter()
        thread(isDaemon = true, name = "js") {
            var lines = ArrayList<String>()
            process.inputStream.bufferedReader().forEachLine { line ->
                if (line == "end") {
                    inbox.put(Frame(lines))
                    lines = ArrayList()
                } else lines.add(line)
            }
            inbox.put(JsClosed)
        }
    }

    private fun tell(line: String) {
        js.write(line)
        js.newLine()
        js.flush()
    }

    /** Sends the views' queued events to React, one a line. */
    private fun sendEvents() {
        for (record in content.command("eventLines").split('\u001e')) if (record.isNotEmpty()) tell("composeEvent $record")
    }

    /**
     * Sends the events of one touch or key. React commits a frame for what they change; the marks
     * around them let the JS ask for one when only an Android view changed.
     */
    private fun sendInput() {
        tell("composeTouched")
        sendEvents()
        tell("composeSettled")
    }

    /** One message from the JS: a note of one line, or a frame to mount. */
    private fun receive(lines: List<String>) {
        val note = lines.singleOrNull()
        when {
            note == "defaultBack" -> window.defaultBack()
            note != null && note.startsWith("styleRequest\t") -> {
                tell("appearanceEvent override ${appearance("override", note.substringAfter('\t'))}")
            }
            note != null && !note.startsWith("composeTree\t") -> System.err.println("source js $note")
            else -> mount(lines)
        }
    }

    private fun mount(lines: List<String>) {
        val tree = lines.firstOrNull { it.startsWith("composeTree\t") } ?: error("a frame without Android content: ${lines.take(3)}")
        check(content.command("mount " + tree.substringAfter('\t')) == "ok") { "mount failed" }
        sendEvents()
        if (frames == 0) {
            ReactMarker.appeared()
            check(!window.decor.viewTreeObserver.dispatchOnPreDraw()) { "Expo splash did not release pre-draw" }
            System.err.println("source Expo splash released")
            answer(JSONObject().put("ready", true))
        }
        frames++
        if (waiting != null) {
            waiting = null
            answer(JSONObject().put("frame", frames))
        }
    }

    private fun point(value: JSONArray) = Pair(Math.round(value.getDouble(0)).toInt(), Math.round(value.getDouble(1)).toInt())

    private fun back(): JSONObject {
        // A window above the Activity's, such as a dialog's, has the keys.
        if (content.command("windowBack") == "true") {
            sendInput()
        } else {
            val stamp = ByteBuffer.wrap(window.back(false)).double
            check(stamp.isFinite() && stamp > 0) { "Activity Back mismatch" }
            tell("hardwareBack $stamp")
        }
        return done()
    }

    private fun done(ok: Boolean = true): JSONObject = JSONObject().put("ok", ok).put("frame", frames)

    /** One order from the agent. Null means the answer comes later, with the next frame. */
    private fun obey(order: JSONObject): JSONObject? = when {
        order.has("controls") -> done().put("nodes", JSONArray(content.command("targets")))
        order.has("from") -> {
            val (x, y) = point(order.getJSONArray("from"))
            require(!order.has("to") || point(order.getJSONArray("to")) == Pair(x, y)) { "a drag is not ported to the Android host yet" }
            val hit = content.command("touch $x $y") == "true"
            if (hit) sendInput()
            done(hit)
        }
        order.has("type") -> {
            val typed = content.command("type " + order.getString("type")) == "true"
            if (typed) sendInput()
            done(typed)
        }
        order.has("enter") -> {
            val sent = content.command("enter") == "true"
            if (sent) sendInput()
            done(sent)
        }
        order.has("picture") -> done(content.command("capture " + order.getString("picture")) == "ok")
        order.has("back") -> back()
        order.has("appearance") -> {
            val value = order.getString("appearance")
            tell("appearanceEvent $value ${appearance("system", value)}")
            done()
        }
        order.has("fontScale") -> {
            val change = Configuration(activity.resources.configuration)
            change.fontScale = order.getDouble("fontScale").toFloat()
            activity.onConfigurationChanged(change)
            done().put("scale", application.reactHost.takeScale())
        }
        order.has("focus") -> {
            val focused = order.getBoolean("focus")
            window.focus(focused)
            tell("lifecycle " + state.apply(if (focused) "focus" else "blur"))
            done()
        }
        order.has("frame") -> {
            // Answers once a frame newer than the one named has been mounted.
            val after = order.getInt("frame")
            if (frames > after) JSONObject().put("frame", frames)
            else {
                waiting = Wait(after, System.nanoTime() + order.optLong("timeout", 5000) * 1_000_000)
                null
            }
        }
        else -> JSONObject().put("error", "unknown order")
    }

    private fun answer(value: JSONObject) {
        protocol.println(value.toString())
        protocol.flush()
    }

    private fun serve() {
        prepare()
        check(state.apply("launch main") == "null") { "unexpected Android launch URL" }
        val initial = state.apply("initial")
        check(state.apply("initialScale 1") == "false 0") { "initial scale mismatch" }
        // The app follows the device's style only when the run has a theme store of its own.
        val follows = System.getenv("PROBE_APPEARANCE") != null
        val scheme = if (follows) appearance("system", System.getenv("PROBE_DEVICE_STYLE") ?: "light").substringBefore(' ') else "light"
        startJs(launch(), initial, scheme)
        thread(isDaemon = true, name = "agent") {
            BufferedReader(System.`in`.reader()).forEachLine { inbox.put(Order(JSONObject(it))) }
            inbox.put(AgentClosed)
        }
        while (true) {
            val pending = waiting
            val message = if (pending == null) inbox.take() else inbox.poll(pending.deadline - System.nanoTime(), TimeUnit.NANOSECONDS)
            when (message) {
                null -> {
                    waiting = null
                    answer(JSONObject().put("frame", frames).put("timeout", true))
                }
                is Frame -> receive(message.lines)
                is Order -> try {
                    obey(message.json)?.let(::answer)
                } catch (error: Exception) {
                    error.printStackTrace()
                    answer(JSONObject().put("error", error.message ?: error.toString()))
                }
                AgentClosed -> break
                JsClosed -> error("the app's JS ended")
            }
        }
        (state as AutoCloseable).close()
        release()
        dispose()
    }

    companion object {
        /** The agent's line. Everything else that prints goes to the error stream. */
        private val protocol = PrintStream(java.io.FileOutputStream(java.io.FileDescriptor.out), false, "UTF-8")

        /**
         * React Native's state modules. They are compiled against small stand-ins named like
         * Android's classes, so they get a class loader that cannot see the real framework.
         */
        @Suppress("UNCHECKED_CAST")
        private fun stateHost(): UnaryOperator<String> {
            val urls = System.getenv("PROBE_STATE_JARS").split(":").map { File(it).toURI().toURL() }
            val loader = URLClassLoader("android-state", urls.toTypedArray(), ClassLoader.getPlatformClassLoader())
            return loader.loadClass("probe.Host").getDeclaredConstructor().newInstance() as UnaryOperator<String>
        }

        private fun platform(file: String): Map<String, String> =
            File(file).readLines().filter { '=' in it && !it.startsWith("#") }.associate { it.substringBefore('=') to it.substringAfter('=') }

        @JvmStatic
        fun main(args: Array<String>) {
            System.setOut(System.err)
            try {
                val params = boot(args, "argo")
                val missing = Internals.missing()
                for (name in missing) System.err.println("android-layout: this Layoutlib has no $name")
                if (System.getenv("PHONE_CHECK") != null) {
                    val report = JSONObject().put("runtime", Internals.runtime(args[0], platform(args[1])))
                    protocol.println(report.put("names", Internals.uses.size).put("missing", JSONArray(missing)))
                    protocol.flush()
                    exitProcess(if (missing.isEmpty()) 0 else 1)
                }
                ArgoHost(params).serve()
            } catch (error: Throwable) {
                error.printStackTrace()
                exitProcess(1)
            }
            exitProcess(0)
        }
    }
}
