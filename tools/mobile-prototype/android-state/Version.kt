package android.os

object Build {
    object VERSION { val SDK_INT: Int get() = error("No Android SDK") }
    object VERSION_CODES { const val Q = 29 }
}
