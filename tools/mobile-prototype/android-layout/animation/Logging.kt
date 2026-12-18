package com.facebook.common.logging
object FLog {
  fun e(tag:String,message:String):Unit=error("$tag $message")
  fun w(tag:String,message:String):Unit=error("$tag $message")
}
