package com.facebook.react.uimanager.events

import com.facebook.react.bridge.WritableMap

abstract class Event<T>(val surfaceId: Int, val viewTag: Int) {
    abstract fun getEventName(): String
    abstract fun getEventData(): WritableMap
}

fun interface EventDispatcher {
    fun dispatchEvent(event: Event<*>)
}
