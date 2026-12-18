package probe

import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.intent.IntentModule

val composer = Uri.parse("argo:///settings/composer")

fun launchURL(context: ReactApplicationContext, command: String): String {
    val module = IntentModule(context)
    val pending = Promise()
    module.getInitialURL(pending)
    check(pending.pending())
    val intent = when (command) {
        "launch view" -> Intent(Intent.ACTION_VIEW, composer)
        "launch main" -> Intent(Intent.ACTION_MAIN)
        "launch ignored" -> Intent(Intent.ACTION_MAIN, composer)
        else -> error("Unsupported launch")
    }
    context.attach(intent)
    val result = pending.result()
    val direct = Promise()
    module.getInitialURL(direct)
    check(direct.result() == result)
    check(result == if (command == "launch view") composer.toString() else null)
    module.invalidate()
    System.err.println("source IntentModule initial $result")
    return result?.toString() ?: "null"
}
