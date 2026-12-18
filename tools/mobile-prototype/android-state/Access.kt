package android.view.accessibility

// No accessibility service is exposed to the prototype.
interface AccessibilityManager {
    interface TouchExplorationStateChangeListener { fun onTouchExplorationStateChanged(enabled: Boolean) }
    interface AccessibilityStateChangeListener { fun onAccessibilityStateChanged(enabled: Boolean) }
    val isEnabled: Boolean
    val isTouchExplorationEnabled: Boolean
    fun addTouchExplorationStateChangeListener(listener: TouchExplorationStateChangeListener)
    fun removeTouchExplorationStateChangeListener(listener: TouchExplorationStateChangeListener)
    fun addAccessibilityStateChangeListener(listener: AccessibilityStateChangeListener)
    fun removeAccessibilityStateChangeListener(listener: AccessibilityStateChangeListener)
    fun sendAccessibilityEvent(event: AccessibilityEvent)
    fun getRecommendedTimeoutMillis(timeout: Int, flags: Int): Int
    companion object { const val FLAG_CONTENT_CONTROLS = 4 }
}

interface AccessibilityEvent {
    val text: MutableList<String?>
    var className: String
    var packageName: String
    companion object {
        const val TYPE_ANNOUNCEMENT = 16384
        fun obtain(type: Int): AccessibilityEvent = error("No announcement service")
    }
}
