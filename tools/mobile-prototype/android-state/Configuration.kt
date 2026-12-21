package android.content.res

class Configuration {
    companion object {
        const val UI_MODE_NIGHT_MASK = 0x30
        const val UI_MODE_NIGHT_NO = 0x10
        const val UI_MODE_NIGHT_YES = 0x20
    }
    // Preserve the normal device type in the lower bits during changes.
    var uiMode = UI_MODE_NIGHT_NO or 1
    fun updateNight(dark: Boolean) {
        val night = if (dark) UI_MODE_NIGHT_YES else UI_MODE_NIGHT_NO
        uiMode = (uiMode and UI_MODE_NIGHT_MASK.inv()) or night
    }
}

class Resources { val configuration = Configuration() }
