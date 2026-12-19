package com.facebook.react.bridge

class WritableMap {
    internal val entries = mutableMapOf<String, Any>()
    fun putInt(key: String,value: Int) { entries[key]=value }
    fun putMap(key: String,value: WritableMap) { entries[key]=value.entries }
    fun putMap(key: String,value: Map<String,Any>) { entries[key]=value }
    fun putString(key: String, value: String) { entries[key] = value }
    fun state() = entries.getValue("app_state") as String
}

object Arguments {
    fun createMap() = WritableMap()
}

typealias WritableNativeMap = WritableMap
class ReactContext(val dispatcher: com.facebook.react.uimanager.events.EventDispatcher)
