package com.facebook.react
interface ReactApplication { val reactHost:ScaleHost }
class ScaleHost {
    val currentReactContext=this
    private var scale:Double?=null
    fun emitDeviceEvent(name:String,value:Double){
        check(name=="argoFontScaleChange" && scale==null)
        scale=value
        System.err.println("source MainActivity $name $value")
    }
    fun takeScale()=checkNotNull(scale).also { scale=null }
}
class ArgoApplication:android.app.Application(),ReactApplication {
    override val reactHost=ScaleHost()
}
