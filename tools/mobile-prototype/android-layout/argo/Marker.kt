package com.facebook.react.bridge
enum class ReactMarkerConstants { CONTENT_APPEARED }
object ReactMarker {
    fun interface MarkerListener { fun logMarker(name:ReactMarkerConstants,tag:String?,instanceKey:Int) }
    private val listeners=mutableSetOf<MarkerListener>()
    fun addListener(listener:MarkerListener){check(listeners.add(listener))}
    fun removeListener(listener:MarkerListener){check(listeners.remove(listener))}
    @JvmStatic fun appeared(){
        check(listeners.size==1)
        listeners.single().logMarker(ReactMarkerConstants.CONTENT_APPEARED,null,1)
    }
}
