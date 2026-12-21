package com.facebook.react.uimanager

import com.facebook.react.bridge.ReactContext
import com.facebook.react.views.textinput.ReactEditText

internal object UIManagerHelper {
    fun getReactContext(edit: ReactEditText) = edit.context
    fun getEventDispatcher(context: ReactContext) = context.dispatcher
    fun getSurfaceId(context: ReactContext) = 1
}
