package probe

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.common.LifecycleState
import com.facebook.react.modules.appstate.AppStateModule

/** The Android modules that only hold state. One command in, one line out. */
class Host : java.util.function.UnaryOperator<String>, AutoCloseable {
    private val context = ReactApplicationContext()
    private val module by lazy { AppStateModule(context) }
    private val appearance = Appearance(context)
    private var motion: Motion? = null
    private val keyboard = Keyboard()
    private val textEvents = com.facebook.react.views.textinput.TextEvents()
    private val dialogs = com.facebook.react.views.modal.DialogKeys()
    private var defaults = 0
    private val device = com.facebook.react.modules.core.DeviceEventManagerModule(context) { defaults++ }

    override fun apply(command: String): String {
        if (command.startsWith("launch ")) return launchURL(context, command).toString()
        val result = if (command == "initial") {
            module.getTypedExportedConstants().getValue("initialAppState") as String
        } else if (command.startsWith("system ") || command.startsWith("override ")) {
            appearance.update(command)
        } else if (command.startsWith("initialScale ")) {
            check(motion == null)
            val scale = command.substringAfter(" ")
            check(scale == "0" || scale == "1")
            context.contentResolver.setScale(scale,false)
            val observer = Motion(context)
            motion = observer
            observer.read()
        } else if (command.startsWith("scale ") || command == "motion") {
            val observer = motion ?: Motion(context).also { motion = it }
            if (command == "motion") observer.read() else observer.change(command.substringAfter(" "))
        } else if (command == "newIntent") {
            device.emitNewIntentReceived(composer)
            context.takeUrl()
        } else if (command.startsWith("accepts ")) {
            textEvents.accepts(command)
        } else if (command.startsWith("select ")) {
            textEvents.select(command)
        } else if (command.startsWith("text ")) {
            textEvents.update(command)
        } else if (command.startsWith("modal ")) {
            dialogs.handle(command)
        } else if (command.startsWith("ime ")) {
            keyboard.update(command.substringAfter(" ").toInt())
        } else if (command == "hardwareBack") {
            device.emitHardwareBackPressed()
            context.takeBack().toString()
        } else if (command == "defaultBack") {
            val before = defaults
            device.invokeDefaultBackPressHandler()
            check(defaults == before + 1)
            "defaultBack"
        } else context.dispatch(command)
        var state: String? = null
        module.getCurrentAppState({ args -> state = (args.single() as WritableMap).state() }, null)
        check(state == if (context.lifecycleState == LifecycleState.RESUMED) "active" else "background")
        return result.ifEmpty { "unchanged" }
    }

    override fun close() {
        module.getTypedExportedConstants()
        motion?.close()
        context.dispatch("destroy")
        appearance.invalidate()
        module.invalidate()
    }
}

fun main() {
    Host().use { host -> for (command in generateSequence(::readLine)) println(host.apply(command)) }
}
