package com.facebook.react.uimanager

import android.content.Context
import android.graphics.drawable.LayerDrawable
import android.view.View
import com.facebook.react.uimanager.drawable.BackgroundDrawable
import com.facebook.react.uimanager.drawable.BorderDrawable
import com.facebook.react.uimanager.style.*
import org.json.JSONObject

// Fixed xhdpi viewport, uniform edges, LTR. Drawables own their paths and paint.
internal object PixelUtil {
    fun Float.dpToPx()=this*2f
    fun Float.pxToDp()=this/2f
    fun Int.pxToDp()=this/2f
    fun toPixelFromDIP(value:Float)=value.dpToPx()
}

internal class Decoration(context:Context, data:JSONObject):View(context),ReactPointerEventsView {
    override val pointerEvents=PointerEvents.NONE
    init {
        importantForAccessibility=IMPORTANT_FOR_ACCESSIBILITY_NO
        val radius=BorderRadiusStyle()
        radius.set(BorderRadiusProp.BORDER_RADIUS,LengthPercentage(data.getDouble("radius").toFloat(),LengthPercentageType.POINT))
        val insets=BorderInsets()
        val width=data.getDouble("strokeWidth").toFloat()
        insets.setBorderWidth(LogicalEdge.ALL,width)
        val fill=BackgroundDrawable(context,radius,insets)
        fill.backgroundColor=data.getLong("fill").toInt()
        background=if(width>0){
            val border=BorderDrawable(context,Spacing(),radius,insets,BorderStyle.SOLID)
            border.setBorderWidth(Spacing.ALL,width*2)
            border.setBorderColor(LogicalEdge.ALL,data.getLong("stroke").toInt())
            System.err.println("source BorderDrawable "+data.getInt("tag")+" "+width+" "+data.getDouble("radius"))
            LayerDrawable(arrayOf(fill,border))
        } else fill
    }
}
