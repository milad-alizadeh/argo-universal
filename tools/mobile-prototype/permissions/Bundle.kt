package android.os
class Bundle : HashMap<String, Any>() {
    fun putString(key: String, value: String) { put(key, value) }
    fun putBoolean(key: String, value: Boolean) { put(key, value) }
}
