package com.facebook.react.uimanager.events

import com.facebook.react.bridge.WritableMap

abstract class Event<T>(var surfaceId:Int=-1,var viewTag:Int=-1) {
    protected fun init(surfaceId:Int,viewTag:Int,time:Long){
        check(time>=0)
        this.surfaceId=surfaceId
        this.viewTag=viewTag
    }
    abstract fun getEventName():String
    open fun getEventData():WritableMap=error("Unsupported event payload")
    open fun onDispose() {}
    open fun canCoalesce()=false
    open fun getCoalescingKey():Short=0
    open fun getEventCategory()=2
    open fun dispatchModern(rctEventEmitter:RCTModernEventEmitter):Unit=error("Unsupported modern dispatch")
}
fun interface EventDispatcher { fun dispatchEvent(event:Event<*>) }
interface RCTModernEventEmitter
object TouchesHelper {
    fun sendTouchEvent(emitter:RCTModernEventEmitter,event:TouchEvent):Unit=error("Use C++ emitter")
}
