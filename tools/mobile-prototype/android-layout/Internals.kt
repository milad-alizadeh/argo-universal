// Every name this host uses that Layoutlib and the Android framework do not promise to keep.
// When a new Android Studio or SDK platform breaks the host, `Internals.missing()` says which
// names it no longer has, each with what stops working.
//
// How a name is written: `a.b.Class` for a class, `a.b.Class#member` for a field or method of
// that name, `a.b.Class#<init>` for its constructor with no arguments.
import java.io.File
import java.lang.reflect.Field

object Internals {
    val uses: List<Pair<String, String>> = listOf(
        // Layoutlib itself: the Android framework built for the desktop.
        "com.android.layoutlib.bridge.Bridge#init" to "everything: Layoutlib's start",
        "com.android.layoutlib.bridge.impl.RenderAction#init" to "everything: a render session",
        "com.android.layoutlib.bridge.android.BridgeContext#setBridgeInflater" to "inflating the app's layouts",
        "android.view.BridgeInflater" to "inflating the app's layouts",
        "com.android.resources.aar.FrameworkResourceRepository" to "framework resources",
        "com.android.internal.lang.System_Delegate#setBootTimeNanos" to "the clock that touches and frames share",
        "android.view.Choreographer_Delegate" to "frames, stepped by the host",
        "android.os.Handler_Delegate" to "messages posted between frames",
        "android.view.AttachInfo_Accessor#setAttachInfo" to "a window root that no window manager made",
        "com.android.internal.policy.PhoneWindow" to "the Activity's own window and decor",
        "com.android.internal.R\$dimen#config_prefDialogWidth" to "the width of dialogs",
        // The framework's own private parts, set as ActivityThread would set them.
        "android.app.ActivityThread#<init>" to "the Activity's launch",
        "android.app.ActivityThread#sCurrentActivityThread" to "the Activity's launch",
        "android.app.Activity#mActivityInfo" to "the Activity's launch",
        "android.app.Activity#mWindow" to "the Activity's window",
        "android.app.Activity#mToken" to "the Activity's task",
        "android.app.Activity#mApplication" to "the Activity's application",
        "android.app.Activity#mComponent" to "the Activity's name",
        "android.app.Activity#mFragments" to "the Activity's fragments",
        "android.content.ContextWrapper#attachBaseContext" to "the Activity's context",
    )

    private val reasons = uses.toMap()

    private fun owner(name: String): Class<*> {
        check(name in reasons) { "add $name to Internals.kt" }
        return Class.forName(name.substringBefore('#'))
    }

    /** A private field of the framework, ready to read and write. */
    fun field(name: String): Field = owner(name).getDeclaredField(name.substringAfter('#')).apply { isAccessible = true }

    /** A new object from a private constructor that takes no arguments. */
    fun create(name: String): Any = owner(name).getDeclaredConstructor().apply { isAccessible = true }.newInstance()

    private fun found(name: String): Boolean = try {
        val type = owner(name)
        val member = name.substringAfter('#', "")
        when (member) {
            "" -> true
            "<init>" -> type.declaredConstructors.any { it.parameterCount == 0 }
            else -> generateSequence(type) { it.superclass }.any { each ->
                each.declaredFields.any { it.name == member } || each.declaredMethods.any { it.name == member }
            }
        }
    } catch (error: ReflectiveOperationException) {
        false
    } catch (error: LinkageError) {
        false
    }

    /** The names this Layoutlib lacks, each with what stops working. */
    fun missing(): List<String> = uses.filter { !found(it.first) }.map { "${it.first}: ${it.second}" }

    /** Which Layoutlib this is: Android Studio's build and the platform it draws as. */
    fun runtime(data: String, platform: Map<String, String>): String {
        val studio = generateSequence(File(data)) { it.parentFile }.firstOrNull { File(it, "Resources/product-info.json").isFile }
        val build = studio?.let { Regex("\"buildNumber\"\\s*:\\s*\"([^\"]+)\"").find(File(it, "Resources/product-info.json").readText()) }
        return "Layoutlib of Android Studio ${build?.groupValues?.get(1) ?: "unknown"}, Android ${platform["ro.build.version.release"]} (API ${platform["ro.build.version.sdk"]})"
    }
}
