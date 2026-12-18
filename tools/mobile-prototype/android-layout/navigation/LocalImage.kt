package com.facebook.react.uimanager

import android.content.Context
import android.graphics.*
import android.widget.ImageView
import com.facebook.react.views.image.ImageResizeMode
import org.json.JSONObject
import java.io.File

// Only bundled images resolved by the local Arena loader are accepted.
internal class LocalImage(context:Context,data:JSONObject):ImageView(context,null,0),ReactPointerEventsView {
    override val pointerEvents=PointerEvents.NONE
    init {
        importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
        val root=File(System.getenv("ARENA_ROOT")?:"/Users/milad/Developer/arena-mobile").canonicalFile
        val file=File(data.getString("bitmap")).canonicalFile
        require(file.startsWith(File(root,"assets/images")) && file.extension=="png")
        val mode=data.getString("resizeMode")
        require(mode in setOf("cover","contain","stretch","center"))
        val size=Rect(0,0,data.getInt("w"),data.getInt("h"))
        val bytes=file.readBytes()
        val source=checkNotNull(BitmapFactory.decodeByteArray(bytes,0,bytes.size))
        source.density=resources.displayMetrics.densityDpi
        val scale=ImageResizeMode.toScaleType(mode)
        val transform=Matrix()
        scale.getTransform(transform,size,source.width,source.height,0.5f,0.5f)
        scaleType=ScaleType.MATRIX
        setImageBitmap(source)
        imageMatrix=transform
        System.err.println("source ImageResizeMode "+mode+" "+source.width+"x"+source.height+" "+size.width()+"x"+size.height())
    }
}
