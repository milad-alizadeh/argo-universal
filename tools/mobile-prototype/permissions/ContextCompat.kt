package androidx.core.content
import android.content.SharedPreferences
object ContextCompat {
    fun checkSelfPermission(context: android.content.Context, permission: String) = context.result(permission)
}
fun SharedPreferences.edit(commit: Boolean, action: SharedPreferences.() -> Unit) {
    check(commit)
    action()
}
