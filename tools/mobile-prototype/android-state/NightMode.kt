package androidx.appcompat.app

object AppCompatDelegate {
    const val MODE_NIGHT_YES = 2
    const val MODE_NIGHT_NO = 1
    const val MODE_NIGHT_FOLLOW_SYSTEM = -1
    var mode = MODE_NIGHT_FOLLOW_SYSTEM
        private set
    fun setDefaultNightMode(value: Int) {
        check(value in listOf(MODE_NIGHT_YES, MODE_NIGHT_NO, MODE_NIGHT_FOLLOW_SYSTEM))
        mode = value
        System.err.println("source AppCompat adapter mode $value")
    }
}
