package probe
import android.Manifest.permission.CAMERA
import android.app.TestActivity
import android.os.Bundle
import expo.modules.adapters.react.permissions.PermissionsService
import expo.modules.core.ModuleRegistry
import expo.modules.core.interfaces.ActivityProvider
import expo.modules.core.interfaces.services.UIManager
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise

private object Reply : Promise {
    override fun resolve(value: Any?) {
        val response = value as Bundle
        println(listOf("result",response["status"],response["granted"],response["canAskAgain"],
            response["expires"]).joinToString(" "))
    }
    override fun reject(code: String, message: String?, cause: Throwable?) = error(code)
}

fun main() {
    val activity = TestActivity()
    val ui = UIManager()
    val service = PermissionsService(activity)
    service.onCreate(ModuleRegistry(ActivityProvider { activity },ui))
    check(service.isPermissionPresentInManifest(CAMERA))
    for (line in generateSequence(::readLine)) {
        when (line) {
            "get" -> Permissions.getPermissionsWithPermissionsManager(service,Reply,CAMERA)
            "request" -> Permissions.askForPermissionsWithPermissionsManager(service,Reply,CAMERA)
            "grant","deny","block" -> activity.answer(line)
            "revoke" -> {
                check(activity.granted)
                activity.granted = false
                println("revoked")
            }
            else -> error("Invalid operation")
        }
    }
    ui.listener.onHostDestroy()
}
