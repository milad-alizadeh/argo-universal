package com.facebook.react
import android.os.Bundle
abstract class ReactActivityDelegate(activity:ReactActivity) : ActivityBack(activity) {
    open fun getLaunchOptions():Bundle?=null
}
