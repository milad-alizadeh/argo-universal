package com.facebook.fbreact.specs

import com.facebook.react.bridge.Callback
import com.facebook.react.bridge.ReactApplicationContext

abstract class NativeAppStateSpec(val reactApplicationContext: ReactApplicationContext) {
    companion object { const val NAME = "AppState" }
    abstract fun getTypedExportedConstants(): Map<String, Any>
    abstract fun getCurrentAppState(success: Callback, error: Callback?)
    abstract fun addListener(eventName: String?)
    abstract fun removeListeners(count: Double)
    open fun invalidate() {}
}

abstract class NativeAppearanceSpec(val reactApplicationContext: ReactApplicationContext) {
    companion object { const val NAME = "Appearance" }
    abstract fun getColorScheme(): String
    abstract fun setColorScheme(style: String)
    abstract fun addListener(eventName: String)
    abstract fun removeListeners(count: Double)
    fun getReactApplicationContextIfActiveOrWarn() =
        reactApplicationContext.takeIf { it.hasActiveReactInstance() }
    open fun invalidate() {}
}

abstract class NativeDeviceEventManagerSpec(context: ReactApplicationContext?) {
    companion object { const val NAME = "DeviceEventManager" }
    val reactApplicationContext = checkNotNull(context)
    fun getReactApplicationContextIfActiveOrWarn() =
        reactApplicationContext.takeIf { it.hasActiveReactInstance() }
    abstract fun invokeDefaultBackPressHandler()
}

abstract class NativeIntentAndroidSpec(val reactApplicationContext: ReactApplicationContext) {
    companion object { const val NAME = "IntentAndroid" }
    abstract fun getInitialURL(promise: com.facebook.react.bridge.Promise)
    abstract fun openURL(url: String?, promise: com.facebook.react.bridge.Promise)
    abstract fun canOpenURL(url: String?, promise: com.facebook.react.bridge.Promise)
    abstract fun openSettings(promise: com.facebook.react.bridge.Promise)
    abstract fun sendIntent(action: String?, extras: com.facebook.react.bridge.ReadableArray?, promise: com.facebook.react.bridge.Promise)
    open fun invalidate() {}
}

abstract class NativeAccessibilityInfoSpec(val reactApplicationContext: ReactApplicationContext) {
    companion object { const val NAME = "AccessibilityInfo" }
    abstract fun isReduceMotionEnabled(successCallback: Callback)
    abstract fun isInvertColorsEnabled(successCallback: Callback)
    abstract fun isGrayscaleEnabled(successCallback: Callback)
    abstract fun isHighTextContrastEnabled(successCallback: Callback)
    abstract fun isTouchExplorationEnabled(successCallback: Callback)
    abstract fun isAccessibilityServiceEnabled(successCallback: Callback)
    abstract fun announceForAccessibility(message: String?)
    abstract fun setAccessibilityFocus(reactTag: Double)
    abstract fun getRecommendedTimeoutMillis(originalTimeout: Double, successCallback: Callback)
    fun getReactApplicationContextIfActiveOrWarn() =
        reactApplicationContext.takeIf { it.hasActiveReactInstance() }
    open fun initialize() {}
    open fun invalidate() {}
}
