package com.facebook.react.bridge
object UiThreadUtil {
    fun assertOnUiThread()=check(Thread.currentThread().name=="main")
}
object SoftAssertions {
    fun assertCondition(ok:Boolean,message:String)=check(ok){message}
}
object ReactSoftExceptionLogger {
    fun logSoftException(tag:String,error:Throwable):Unit=throw IllegalStateException(tag,error)
}
