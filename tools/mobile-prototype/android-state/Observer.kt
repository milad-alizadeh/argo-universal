package android.database

import android.net.Uri

abstract class ContentObserver(handler: Thread) {
    init { check(handler == Thread.currentThread()) }
    abstract fun onChange(selfChange: Boolean)
    abstract fun onChange(selfChange: Boolean, uri: Uri?)
}
