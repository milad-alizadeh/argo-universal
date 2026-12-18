package com.facebook.react.bridge
interface Dynamic {
    val type:ReadableType
    fun asDouble():Double
    fun asArray():ReadableArray
    fun asString():String?
}
