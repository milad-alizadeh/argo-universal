package expo.modules.kotlin.viewevent

import android.view.View

// Host substitute for Expo's ViewEvent, which needs a ReactContext and the
// native event emitter. Same constructor and call; the host owns delivery.
fun interface ViewEventCallback<T> {
    operator fun invoke(arg: T)
}

open class ViewEvent<T>(
    private val name: String,
    private val view: View,
    private val coalescingKey: CoalescingKey<T>?
) : ViewEventCallback<T> {
    override operator fun invoke(arg: T) = sink(view, name, arg)

    companion object {
        @JvmStatic var sink: (View, String, Any?) -> Unit = { _, _, _ -> }
    }
}
