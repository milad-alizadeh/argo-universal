package androidx.core.app
object ActivityCompat {
    fun shouldShowRequestPermissionRationale(activity: android.app.Activity, permission: String) =
        (activity as android.app.TestActivity).shouldShowRequestPermissionRationale(permission)
}
