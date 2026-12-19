package android.content.pm
class PackageManager {
    companion object {
        const val PERMISSION_GRANTED = 0
        const val PERMISSION_DENIED = -1
        const val GET_PERMISSIONS = 4096
    }
    class NameNotFoundException : Exception()
    class PackageInfo(val requestedPermissions: Array<String>?)
    fun getPackageInfo(name: String, flags: Int): PackageInfo? =
        if (name == "local.prototype" && flags == GET_PERMISSIONS)
            PackageInfo(arrayOf(android.Manifest.permission.CAMERA)) else null
}
