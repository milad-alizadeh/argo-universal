package probe

import androidx.appcompat.app.AppCompatDelegate
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.appearance.AppearanceModule

class Appearance(private val context: ReactApplicationContext) {
    private val module = AppearanceModule(context)
    private var systemDark = false
    private var previous: String? = null

    fun update(command: String): String {
        val (action, value) = command.split(' ')
        when (action) {
            "system" -> {
                check(value == "dark" || value == "light")
                systemDark = value == "dark"
            }
            "override" -> module.setColorScheme(value)
            else -> error("Unsupported appearance command")
        }
        val dark = when (AppCompatDelegate.mode) {
            AppCompatDelegate.MODE_NIGHT_YES -> true
            AppCompatDelegate.MODE_NIGHT_NO -> false
            else -> systemDark
        }
        context.resources.configuration.updateNight(dark)
        module.onConfigurationChanged(context)
        val actual = module.getColorScheme()
        check(actual == if (dark) "dark" else "light")
        val event = context.takeAppearance()
        check(event == if (previous != actual) actual else null)
        previous = actual
        return "$actual ${event != null}"
    }
    fun invalidate() = module.invalidate()
}
