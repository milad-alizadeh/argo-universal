package com.facebook.react.uimanager
object ViewProps {
    const val HIDDEN="hidden"
    const val SCROLL="scroll"
}

internal fun UIManagerHelper.getSurfaceId(root:android.view.ViewGroup):Int {
    check(root is Navigation)
    return 1
}
internal fun UIManagerHelper.getUIManager(context:com.facebook.react.bridge.ReactContext,type:Int):ActiveTouches? =
    error("Full Fabric UIManager unavailable")
internal interface ActiveTouches {
    fun markActiveTouchForTag(surfaceId:Int,tag:Int)
    fun sweepActiveTouchForTag(surfaceId:Int,tag:Int)
}
