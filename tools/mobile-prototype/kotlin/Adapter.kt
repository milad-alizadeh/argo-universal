package expo.modules.ui
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
typealias ModifierList = List<Nothing>
val android.graphics.Color?.composeOrNull:Color?
  get() { check(this==null); return null }
object ModifierRegistry {
  fun applyModifiers(list:ModifierList,a:Unit,b:Unit,c:Unit):Modifier {
    check(list.isEmpty())
    return Modifier
  }
}
class UIComposableScope
class Slot { @Composable fun Content(){ error("no slots") } }
fun findChildSlotView(view:Unit,name:String):Slot? {
    check(name=="thumbContent")
    return null
}
