package com.facebook.react.uimanager

import android.content.Context
import com.facebook.react.views.view.ViewGroupClickEvent
import android.graphics.Rect
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import android.view.View
import android.widget.FrameLayout
import com.facebook.react.touch.ReactHitSlopView
import java.nio.ByteBuffer
import com.facebook.react.uimanager.events.EventDispatcher
import com.facebook.react.uimanager.events.TouchEvent
import com.facebook.react.common.annotations.UnstableReactNativeAPI

// A flat input projection of the exposed Yoga responders. No UI painting.
private class Target(context:Context,parts:List<String>):View(context),ReactPointerEventsView,ReactHitSlopView {
    override val pointerEvents=PointerEvents.parsePointerEvents(parts[6])
    override val hitSlopRect=Rect(parts[7].toInt(),parts[8].toInt(),parts[9].toInt(),parts[10].toInt())
    init {
        id=parts[0].toInt()
        isEnabled=parts[5]=="1"
        if(parts[12].isNotEmpty())contentDescription=android.util.Base64.decode(parts[12],0).decodeToString()
        isFocusable=parts[11]=="1"
        layoutParams=FrameLayout.LayoutParams(parts[3].toInt(),parts[4].toInt()).apply{
            leftMargin=parts[1].toInt()
            topMargin=parts[2].toInt()
        }
    }
}

class Navigation(context:Context):FrameLayout(context) {
    private val dispatcher=JSTouchDispatcher(this)
    private val trace=ByteBuffer.allocate(2*29)

    private var clicked=0

    fun controls():ByteArray {
        val result=JSONArray()
        for(i in 0 until childCount){
            val target=getChildAt(i) as? Target ?: continue
            val node=target.createAccessibilityNodeInfo()
            val rect=Rect()
            node.getBoundsInScreen(rect)
            result.put(JSONObject().apply{
                put("tag",target.id)
                put("label",node.contentDescription?.toString().orEmpty())
                put("visible",node.isVisibleToUser)
                put("enabled",node.isEnabled)
                put("press",node.isClickable && node.actionList.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK))
                put("screenBoundsPx",JSONArray(listOf(rect.left,rect.top,rect.right,rect.bottom)))
            })
        }
        return result.toString().toByteArray()
    }

    fun activate(tag:Int):ByteArray {
        clicked=0
        val target=findViewById<View>(tag) as? Target
        if(hasWindowFocus() && target!=null && target.isEnabled && target.isClickable && target.createAccessibilityNodeInfo().isVisibleToUser){
            val handled=target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,null)
            check(handled && clicked==tag)
            System.err.println("source Android ACTION_CLICK $clicked")
        }
        return ByteBuffer.allocate(4).putInt(clicked).array()
    }

    fun mount(tree:String){
        removeAllViews()
        if(tree.isNotEmpty())for(row in tree.split(";")){
            val view=Target(context,row.split(","))
            if(view.isFocusable)view.setOnClickListener { sink.dispatchEvent(ViewGroupClickEvent(1,it.id)) }
            addView(view)
        }
    }

    override fun onInterceptTouchEvent(event:MotionEvent)=true
    private val sink=EventDispatcher { touch ->
        if(touch is ViewGroupClickEvent){
            check(touch.surfaceId==1 && !touch.canCoalesce() && clicked==0)
            check(touch.getEventName()=="topClick" && touch.getEventData().entries.isEmpty())
            clicked=touch.viewTag
            System.err.println("source ViewGroupClickEvent "+touch.getEventName()+" "+clicked)
            return@EventDispatcher
        }
        check(touch is TouchEvent && !touch.canCoalesce() && touch.surfaceId==1)
        val event=touch.getMotionEvent()
        trace.put(event.actionMasked.toByte()).putInt(touch.viewTag).putLong(event.eventTimeNanos)
            .putFloat(event.x).putFloat(event.y).putFloat(touch.viewX).putFloat(touch.viewY)
        System.err.println("source JSTouchDispatcher "+touch.getEventName()+" "+touch.viewTag)
        touch.onDispose()
    }

    @OptIn(UnstableReactNativeAPI::class)
    override fun onTouchEvent(event:MotionEvent):Boolean {
        dispatcher.handleTouchEvent(event,sink,null)
        return true
    }

    fun contact(x:Float,y:Float,cancel:Boolean):ByteArray {
        trace.clear()
        val down=android.os.SystemClock.uptimeMillis()
        for(action in intArrayOf(MotionEvent.ACTION_DOWN,if(cancel)MotionEvent.ACTION_CANCEL else MotionEvent.ACTION_UP)){
            val event=MotionEvent.obtain(down,android.os.SystemClock.uptimeMillis(),action,x,y,0)
            try {
                event.source=android.view.InputDevice.SOURCE_TOUCHSCREEN
                check(rootView!==this && rootView.dispatchTouchEvent(event))
            } finally {event.recycle()}
        }
        check(!trace.hasRemaining())
        return trace.array()
    }
}
