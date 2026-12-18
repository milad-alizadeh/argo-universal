package com.facebook.react.uimanager

import android.content.Context
import android.graphics.*
import android.text.SpannableString
import android.text.Spanned
import android.util.Base64
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import com.facebook.react.views.text.internal.span.CustomLineHeightSpan
import java.io.ByteArrayOutputStream
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

// Input goes to the surrounding Yoga responder in the same Android root.
private class Label(context:Context):TextView(context,null,0),ReactPointerEventsView {
    override val pointerEvents=PointerEvents.NONE
}

private class Hint(context:Context):android.widget.EditText(context,null,0),ReactPointerEventsView {
    override val pointerEvents=PointerEvents.NONE
}

class Labels(private val root:Navigation) {
    private val fonts=mutableMapOf<String,Typeface>()
    private val mounted=mutableListOf<View>()
    private val exact=View.MeasureSpec.EXACTLY
    private fun font(name:String):Typeface {
        require(name in listOf("GTAmerica-Medium","GTAmerica-Regular","GTAmerica-CompressedMedium"))
        return fonts.getOrPut(name){
            val arena=System.getenv("ARENA_ROOT")?:"/Users/milad/Developer/arena-mobile"
            Typeface.createFromFile(File(arena,"android/app/src/main/assets/fonts/$name.otf"))
        }
    }
    private fun hint(data:JSONObject):Hint {
        val style=data.getJSONObject("style")
        require(style.getString("textAlignVertical")=="center" && style.getInt("paddingVertical")==0)
        return Hint(root.context).apply {
            background=null
            setPadding(0,0,0,0)
            setSingleLine(true)
            typeface=font(style.getString("fontFamily"))
            setTextSize(TypedValue.COMPLEX_UNIT_PX,style.getInt("fontSize")*2f)
            setTextColor(Color.parseColor(style.getString("color")))
            setHintTextColor(Color.parseColor(data.getString("hintColor")))
            gravity=Gravity.CENTER_VERTICAL or Gravity.START
            hint=data.getString("hint")
            setText(data.getString("text"))
            isEnabled=false
            isCursorVisible=false
        }
    }
    private fun label(data:JSONObject):Label {
        val style=data.getJSONObject("style")
        val pixels=style.getInt("fontSize")*2f
        val line=style.getInt("lineHeight")*2f
        val content=SpannableString(data.getString("text"))
        if(content.isNotEmpty())content.setSpan(CustomLineHeightSpan(line),0,content.length,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return Label(root.context).apply {
            typeface=font(style.getString("fontFamily"))
            setPadding(0,0,0,0)
            includeFontPadding=style.optBoolean("includeFontPadding",true)
            setTextSize(TypedValue.COMPLEX_UNIT_PX,pixels)
            setTextColor(Color.parseColor(style.getString("color")))
            gravity=Gravity.TOP or when(style.optString("textAlign","left")){
                "center"->Gravity.CENTER_HORIZONTAL
                "left"->Gravity.LEFT
                "right"->Gravity.RIGHT
                else->error("Unsupported alignment")
            }
            letterSpacing=style.optDouble("letterSpacing",0.0).toFloat()*2f/pixels
            if(style.has("fontVariant")){
                require(style.getJSONArray("fontVariant").toString()=="[\"tabular-nums\"]")
                fontFeatureSettings="'tnum'"
            }
            alpha=style.optDouble("opacity",1.0).toFloat()
            text=content
        }
    }

    fun measure(json:String):ByteArray {
        val data=JSONObject(json)
        val limit=data.getInt("limit")
        val spec=if(limit<0)0 else View.MeasureSpec.makeMeasureSpec(limit,View.MeasureSpec.AT_MOST)
        val view=label(data)
        view.measure(spec,0)
        return java.nio.ByteBuffer.allocate(8).putInt(view.measuredWidth).putInt(view.measuredHeight).array()
    }

    fun mount(json:String):ByteArray {
        for(view in mounted)if(view.parent===root)root.removeView(view)
        mounted.clear()
        val labels=JSONArray(json)
        for(i in 0 until labels.length()){
            val data=labels.getJSONObject(i)
            val view=when {
                data.has("hint")->hint(data)
                data.has("bitmap")->LocalImage(root.context,data)
                data.has("vector")->com.horcrux.svg.VectorLayer(root.context,data.getJSONObject("vector"))
                data.has("fill")->Decoration(root.context,data)
                else->label(data)
            }
            if(view is TextView)view.id=data.getInt("tag")
            val params=FrameLayout.LayoutParams(data.getInt("w"),data.getInt("h"))
            params.setMargins(data.getInt("x"),data.getInt("y"),0,0)
            root.addView(view,params)
            mounted.add(view)
        }
        root.rootView.measure(View.MeasureSpec.makeMeasureSpec(786,exact),View.MeasureSpec.makeMeasureSpec(1520,exact))
        root.rootView.layout(0,0,786,1520)
        val results=JSONObject()
        for((position,view) in mounted.withIndex()){
            val data=labels.getJSONObject(position)
            if(data.optBoolean("mountedOnly"))continue
            val key=when(view){
                is TextView->view.id.toString()
                is Decoration->"box"+data.getInt("tag")
                else->"image"+data.getInt("tag")
            }
            val bitmap=Bitmap.createBitmap(view.width,view.height,Bitmap.Config.ARGB_8888)
            val canvas=Canvas(bitmap)
            val layer=canvas.saveLayerAlpha(null,Math.round(255*view.alpha))
            view.draw(canvas)
            canvas.restoreToCount(layer)
            val png=ByteArrayOutputStream()
            check(bitmap.compress(Bitmap.CompressFormat.PNG,100,png))
            bitmap.recycle()
            results.put(key,Base64.encodeToString(png.toByteArray(),Base64.NO_WRAP))
        }
        return results.toString().toByteArray()
    }

    fun nodes():ByteArray {
        val result=JSONArray()
        for(view in mounted){
            if(view !is TextView)continue
            val node=view.createAccessibilityNodeInfo()
            val bounds=Rect()
            node.getBoundsInScreen(bounds)
            result.put(JSONObject().apply{
                put("tag",view.id)
                put("class",node.className.toString())
                put("text",node.text.toString())
                put("visible",node.isVisibleToUser)
                put("enabled",node.isEnabled)
                put("screenBoundsPx",JSONArray(listOf(bounds.left,bounds.top,bounds.right,bounds.bottom)))
                if(view is Hint){
                    put("hint",node.hintText)
                    put("showingHint",node.isShowingHintText)
                    put("focused",node.isFocused)
                }
                put("lines",view.lineCount)
                put("baselinePx",view.baseline)
            })
        }
        return result.toString().toByteArray()
    }
}
