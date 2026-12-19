package com.facebook.react.bridge

import com.facebook.react.common.LifecycleState

// A process-local event source for the RN module, with ordered lifecycle callbacks.
class ReactApplicationContext : android.content.Context() {
    private var activity: android.app.Activity? = null
    fun getCurrentActivity() = activity
    fun attach(intent: android.content.Intent) {
        check(activity == null && lifecycleState == LifecycleState.RESUMED)
        activity = android.app.Activity(intent, resources)
        listeners.toList().forEach { it.onHostResume() }
    }
    private var url: String? = null
    fun takeUrl() = checkNotNull(url).also { url = null }
    private var appearance: String? = null
    fun takeAppearance() = appearance.also { appearance = null }
    var lifecycleState = LifecycleState.RESUMED
        private set
    private val listeners = linkedSetOf<LifecycleEventListener>()
    private var focus: WindowFocusChangeListener? = null
    private var active = true
    private var focused = true
    private val events = mutableListOf<String>()

    fun addLifecycleEventListener(listener: LifecycleEventListener?) {
        check(listeners.add(checkNotNull(listener)))
    }
    fun removeLifecycleEventListener(listener: LifecycleEventListener) {
        check(listeners.remove(listener))
    }
    fun addWindowFocusChangeListener(listener: WindowFocusChangeListener) {
        check(focus == null)
        focus = listener
    }
    fun hasActiveReactInstance() = active
    fun runOnUiQueueThread(task: Runnable) {
        UiThreadUtil.assertOnUiThread()
        task.run()
    }
    private var backTime: Double? = null
    fun takeBack() = checkNotNull(backTime).also { backTime = null }
    private var motion: Boolean? = null
    fun takeMotion() = motion.also { motion = null }
    fun emitDeviceEvent(name: String, payload: Any?) {
        if (name == "reduceMotionDidChange") {
            check(motion==null)
            motion = payload as Boolean
            System.err.println("source AccessibilityInfoModule $name $motion")
            return
        }
        if (name == "url") {
            check(active && lifecycleState == LifecycleState.RESUMED && url == null)
            url = (payload as Map<*, *>)["url"] as String
            System.err.println("source DeviceEventManagerModule url $url")
            return
        }
        if (name == "hardwareBackPress") {
            check(focused && active && lifecycleState == LifecycleState.RESUMED && backTime == null)
            backTime = (payload as Map<*, *>)["timeStamp"] as Double
            System.err.println("source DeviceEventManagerModule hardwareBackPress $backTime")
            return
        }
        if (name == "appearanceChanged") {
            check(appearance == null)
            appearance = (payload as Map<*, *>)["colorScheme"] as String
            System.err.println("source Android appearanceChanged $appearance")
            return
        }
        val value = when (name) {
            "appStateDidChange" -> (payload as WritableMap).state()
            "appStateFocusChange" -> if (payload as Boolean) "focus" else "blur"
            else -> error("Unsupported Android event")
        }
        System.err.println("source Android $name $value")
        events.add(value)
    }
    private fun focusWindow(hasFocus: Boolean) {
        if (focused != hasFocus) {
            focused = hasFocus
            checkNotNull(focus).onWindowFocusChange(hasFocus)
        }
    }
    fun dispatch(command: String): String {
        check(listeners.isNotEmpty())
        when (command) {
            "background" -> {
                check(lifecycleState == LifecycleState.RESUMED)
                focusWindow(false)
                lifecycleState = LifecycleState.BEFORE_RESUME
                listeners.toList().forEach { it.onHostPause() }
            }
            "foreground" -> {
                check(lifecycleState == LifecycleState.BEFORE_RESUME)
                lifecycleState = LifecycleState.RESUMED
                listeners.toList().forEach { it.onHostResume() }
                focusWindow(true)
            }
            "focus", "blur" -> {
                check(lifecycleState == LifecycleState.RESUMED)
                focusWindow(command == "focus")
            }
            "destroy" -> {
                active = false
                listeners.toList().forEach { it.onHostDestroy() }
                checkNotNull(focus).onWindowFocusChange(false)
                check(events.isEmpty())
                lifecycleState = LifecycleState.BEFORE_CREATE
            }
            else -> error("Unsupported lifecycle command")
        }
        return events.joinToString(" ").also { events.clear() }
    }
}

object UiThreadUtil {
    fun getUiThreadHandler() = Thread.currentThread()
    fun assertOnUiThread() = check(Thread.currentThread().name == "main")
    fun runOnUiThread(task: () -> Unit) {
        check(Thread.currentThread().name == "main")
        task()
    }
}

class JSApplicationIllegalArgumentException(message: String) : IllegalArgumentException(message)
enum class ReadableType { String, Number, Boolean, Null }
interface ReadableArray {
    fun size(): Int
    fun getMap(i: Int): ReadableMap?
}
interface ReadableMap {
    fun getString(name: String): String?
    fun getType(name: String): ReadableType
    fun getDouble(name: String): Double
    fun getBoolean(name: String): Boolean
}
class Promise {
    private val results = mutableListOf<Any?>()
    fun resolve(value: Any?) { results.add(value) }
    fun reject(error: Throwable): Unit = throw error
    fun pending() = results.isEmpty()
    fun result() = results.single()
}

