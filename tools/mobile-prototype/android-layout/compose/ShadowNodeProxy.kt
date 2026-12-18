package expo.modules.kotlin.views

// Host substitute for Expo's ShadowNodeProxy, which writes a view's size into its Fabric state
// through JNI. Same constructor and calls; the host gives the size to the view's Yoga node.
class ShadowNodeProxy(private val view: ExpoView) {
    // The size the view takes as its style, in dp. Null leaves a dimension to the style it was given.
    fun setStyleSize(width: Double?, height: Double?) = sink(view, width, height)

    fun setViewSize(width: Double, height: Double) = sink(view, width, height)

    // Where a nested React view is drawn, for React Native's measure calls, which nothing here makes.
    fun setContentOrigin(x: Double, y: Double) {}

    fun clearContentOrigin() {}

    companion object {
        @JvmStatic var sink: (ExpoView, Double?, Double?) -> Unit = { _, _, _ -> }
    }
}
