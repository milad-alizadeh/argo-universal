@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
package expo.modules.ui

import androidx.compose.runtime.*
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.unit.*
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import expo.modules.kotlin.views.FunctionalComposableScope
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ImageInfo

fun main(){
    val scope=FunctionalComposableScope()
    var enabled by mutableStateOf(false)
    var checked by mutableStateOf(false)
    var label by mutableStateOf("")
    var change:Boolean?=null
    val scene=ImageComposeScene(656,104,density=Density(2f)){
        MaterialTheme {
            Row(Modifier.fillMaxWidth().toggleable(checked,enabled=enabled,role=Role.Switch){change=it},
                horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                Text(label,Modifier.weight(1f))
                scope.SwitchContent(SwitchProps(value=checked,enabled=enabled,nativeClickable=false)) { error("row owns input") }
            }
        }
    }
    var frame=0L
    val bitmap=Bitmap()
    check(bitmap.allocPixels(ImageInfo.makeN32Premul(656,104)))
    fun draw(transfer:Boolean):ByteArray{
        var pixels=ByteArray(0)
        var count=0
        do {
            frame+=16666667
            scene.render(frame).use { image ->
                if(transfer && !scene.hasInvalidations()){check(image.readPixels(bitmap));pixels=checkNotNull(bitmap.readPixels())}
            }
            check(++count<120)
        }while(scene.hasInvalidations())
        return pixels
    }
    try{
        for(line in generateSequence(::readLine)){
            if(line=="tap"){
                check(enabled)
                change=null
                for(type in listOf(PointerEventType.Press,PointerEventType.Release)){
                    scene.sendPointerEvent(type,Offset(580f,48f),type=PointerType.Touch)
                }
                draw(false)
                println("change "+checkNotNull(change))
            }else{
                val parts=line.split(" ",limit=3)
                checked=parts[0].toBooleanStrict()
                enabled=parts[1].toBooleanStrict()
                label=parts[2]
                val pixels=draw(true)
                check(pixels.size==656*104*4)
                println("paint $checked")
                System.out.write(pixels)
                System.out.flush()
            }
        }
    }finally{bitmap.close();scene.close()}
}
