package expo.modules.core.interfaces.services
import expo.modules.core.interfaces.LifecycleEventListener
class UIManager {
    lateinit var listener: LifecycleEventListener
    fun registerLifecycleEventListener(value: LifecycleEventListener) { listener = value }
}
