package android.content

import android.database.ContentObserver
import android.net.Uri
import android.provider.Settings

class ContentResolver {
    private val observers = mutableMapOf<ContentObserver,Uri>()
    var scale: String? = null
        private set
    fun registerContentObserver(uri: Uri, descendants: Boolean, observer: ContentObserver) {
        check(!descendants && observers.put(observer,uri)==null)
    }
    fun unregisterContentObserver(observer: ContentObserver) { checkNotNull(observers.remove(observer)) }
    fun setScale(raw: String?, resumed: Boolean) {
        val uri = Settings.Global.getUriFor(Settings.Global.TRANSITION_ANIMATION_SCALE)
        val matching = observers.filterValues { it.toString()==uri.toString() }.keys
        check(matching.size == if (resumed) 1 else 0)
        scale = raw
        matching.forEach { it.onChange(false,uri) }
    }
    fun assertDetached() = check(observers.isEmpty())
}
