package android.provider
object Settings {
    const val ACTION_MANAGE_WRITE_SETTINGS = "unsupported"
    object System {
        fun canWrite(context: android.content.Context): Boolean = error("Unsupported settings access")
    }
}
