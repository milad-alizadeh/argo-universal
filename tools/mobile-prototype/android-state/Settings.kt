package android.provider

import android.content.ContentResolver
import android.net.Uri

object Settings {
    const val ACTION_APPLICATION_DETAILS_SETTINGS = "android.settings.APPLICATION_DETAILS_SETTINGS"
    class SettingNotFoundException : Exception()
    object Global {
        const val TRANSITION_ANIMATION_SCALE = "transition_animation_scale"
        fun getString(resolver: ContentResolver, key: String): String? {
            check(key == TRANSITION_ANIMATION_SCALE)
            return resolver.scale
        }
        fun getUriFor(key: String) = Uri.setting("global",key)
    }
    object Secure {
        const val ACCESSIBILITY_DISPLAY_INVERSION_ENABLED = "accessibility_display_inversion_enabled"
        fun getInt(resolver: ContentResolver, key: String, default: Int? = null): Int =
            default ?: throw SettingNotFoundException()
        fun getUriFor(key: String) = Uri.setting("secure",key)
    }
}
