package com.facebook.react.defaults
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
object DefaultNewArchitectureEntryPoint { const val fabricEnabled=true }
abstract class DefaultReactActivityDelegate(activity:ReactActivity, val component:String, fabric:Boolean):ReactActivityDelegate(activity) {
    init { check(fabric && component==activity.mainComponentName) }
}
