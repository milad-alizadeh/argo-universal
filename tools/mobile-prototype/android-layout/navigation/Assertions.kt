package com.facebook.infer.annotation
object Assertions {
    fun assertCondition(ok:Boolean,message:String)=check(ok){message}
    fun <T:Any> assertNotNull(value:T?):T=checkNotNull(value)
}
