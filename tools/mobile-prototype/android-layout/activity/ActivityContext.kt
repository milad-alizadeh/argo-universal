package com.facebook.react.bridge

import android.app.Activity

// A single, synchronous sink confined to the Layoutlib UI thread.
class ReactApplicationContext(private val activity:Activity) {
    var timestamp:Double?=null
        private set
    var emissions=0
        private set
    fun hasActiveReactInstance()=activity.hasWindowFocus()
    fun runOnUiQueueThread(task:Runnable){
        UiThreadUtil.assertOnUiThread()
        check(hasActiveReactInstance())
        task.run()
    }
    fun emitDeviceEvent(name:String,payload:Any?){
        UiThreadUtil.assertOnUiThread()
        check(hasActiveReactInstance() && name=="hardwareBackPress" && timestamp==null)
        timestamp=(payload as Map<*,*>)["timeStamp"] as Double
        emissions++
        System.err.println("source DeviceEventManagerModule hardwareBackPress $timestamp")
    }
    fun takeBack():Double=checkNotNull(timestamp).also { timestamp=null }
}
