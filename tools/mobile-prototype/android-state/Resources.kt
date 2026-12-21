package android.content

import android.net.Uri

open class Context(val resources: android.content.res.Resources = android.content.res.Resources()) {
    companion object { const val ACCESSIBILITY_SERVICE = "accessibility" }
    val applicationContext get() = this
    val contentResolver = ContentResolver()
    fun getSystemService(key: String): Any? {
        check(key == ACCESSIBILITY_SERVICE)
        return null
    }
    val packageManager: Any? get() = error("No package manager")
    val packageName: String get() = error("No installed package")
    fun startActivity(intent: Intent): Nothing = error("Outbound intents unavailable")
}

class ComponentName(val packageName: String)

class Intent(val action: String? = null, val data: Uri? = null) {
    companion object {
        const val ACTION_VIEW = "android.intent.action.VIEW"
        const val ACTION_MAIN = "android.intent.action.MAIN"
        const val CATEGORY_DEFAULT = "android.intent.category.DEFAULT"
        const val FLAG_ACTIVITY_NEW_TASK = 0x10000000
        const val FLAG_ACTIVITY_NO_HISTORY = 0x40000000
        const val FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS = 0x00800000
    }
    val component: ComponentName? get() = error("No component lookup")
    fun resolveActivity(manager: Any): ComponentName? = error("No intent resolution")
    fun setAction(action: String): Intent = error("Read-only intent")
    fun setData(data: Uri): Intent = error("Read-only intent")
    fun addCategory(category: String): Intent = error("Read-only intent")
    fun addFlags(flags: Int): Intent = error("Read-only intent")
    fun putExtra(key: String?, value: Any?): Intent = error("Read-only intent")
}
