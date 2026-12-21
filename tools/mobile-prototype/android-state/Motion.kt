package probe

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.common.LifecycleState
import com.facebook.react.modules.accessibilityinfo.AccessibilityInfoModule

class Motion(private val context: ReactApplicationContext) {
    private val module = AccessibilityInfoModule(context)
    init {
        check(context.lifecycleState == LifecycleState.RESUMED)
        module.initialize()
        module.onHostResume()
    }
    private var previous: Boolean? = null
    fun read(): String {
        var value: Boolean? = null
        module.isReduceMotionEnabled { value = it.single() as Boolean }
        val current = checkNotNull(value)
        val changed = previous != null && previous != current
        check(context.takeMotion() == if (changed) current else null)
        previous = current
        return "$current ${if (changed) 1 else 0}"
    }
    fun change(raw: String): String {
        if (previous == null) read()
        context.contentResolver.setScale(raw,context.lifecycleState == LifecycleState.RESUMED)
        return read()
    }
    fun close() {
        if (context.lifecycleState == LifecycleState.RESUMED) module.onHostPause()
        context.contentResolver.assertDetached()
        module.invalidate()
    }
}
