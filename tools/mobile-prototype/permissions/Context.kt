package android.content

import android.content.pm.PackageManager

open class Context {
    companion object { const val MODE_PRIVATE = 0 }
    val packageManager = PackageManager()
    val packageName = "local.prototype"
    val applicationContext get() = this
    private val preferences = SharedPreferences()
    var granted = false
    fun result(permission: String): Int {
        check(permission == android.Manifest.permission.CAMERA)
        return if (granted) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED
    }
    fun getSharedPreferences(name: String, mode: Int): SharedPreferences {
        check(name == "expo.modules.permissions.asked" && mode == MODE_PRIVATE)
        return preferences
    }
    fun startActivity(intent: Intent): Unit = error("No external activities")
}

class SharedPreferences {
    private val values = mutableMapOf<String,Boolean>()
    fun getBoolean(key: String, fallback: Boolean) = values[key] ?: fallback
    fun putBoolean(key: String, value: Boolean) { values[key] = value }
}

class Intent(action: String) {
    companion object { const val FLAG_ACTIVITY_NEW_TASK = 0x10000000 }
    var data: String? = null
    fun addFlags(flags: Int): Unit = error("No intents")
}
