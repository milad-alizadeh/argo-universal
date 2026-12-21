package android.app

import android.content.Context
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

open class Activity : Context()

class TestActivity : Activity(), PermissionAwareActivity {
    private var pending: (() -> Unit)? = null
    var rationale = false
        private set

    override fun checkPermission(permission: String, pid: Int, uid: Int) = checkSelfPermission(permission)
    override fun checkSelfPermission(permission: String) = result(permission)
    override fun shouldShowRequestPermissionRationale(permission: String) = rationale

    override fun requestPermissions(permissions: Array<String>, requestCode: Int, listener: PermissionListener?) {
        check(pending == null && permissions.single() == android.Manifest.permission.CAMERA)
        pending = {
            checkNotNull(listener).onRequestPermissionsResult(requestCode, permissions,
                intArrayOf(checkSelfPermission(permissions.single())))
        }
        println("prompt")
    }

    fun answer(value: String) {
        val callback = checkNotNull(pending)
        pending = null
        granted = value == "grant"
        rationale = value == "deny"
        callback()
    }
}
