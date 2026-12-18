package com.facebook.react.views.textinput

import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import java.util.Base64

internal class ReactEditText(val id: Int, val context: ReactContext) : NativeCounter() {
    var disableTextDiffing = false
    var selectionStart = 0
    var selectionEnd = 0
    val stateWrapper: TextState? = TextState(id)
}

internal class TextState(private val tag: Int) {
    var count = 0
    fun updateState(state: WritableMap) {
        check(state.entries["opaqueCacheId"] == tag)
        count = state.entries["mostRecentEventCount"] as Int
    }
}

internal class Field(val tag: Int) {
    private val output = mutableListOf<String>()
    private val context = ReactContext { event ->
        check(event.surfaceId == 1 && event.viewTag == tag)
        val data = event.getEventData().entries
        val selection = data["selection"] as Map<*,*>
        val name = event.getEventName()
        val range = "${selection["start"]} ${selection["end"]}"
        val count = data["eventCount"] ?: 0
        if (name == "topChange") {
            check(data["target"] == tag && count == stateCount()+1)
            val text = Base64.getEncoder().encodeToString((data["text"] as String).toByteArray())
            output.add("$name $tag $range $count :$text")
        } else {
            check(name == "topSelectionChange")
            output.add("$name $tag $range")
        }
        System.err.println("source Android editor $name $tag $range $count")
    }
    val view = ReactEditText(tag,context)
    fun accepts(count: Int) = view.canUpdateWithEventCount(count)
    private fun stateCount(): Int = checkNotNull(view.stateWrapper).count
    val watcher = ReactTextInputTextWatcher(context,view)
    val selections = ReactTextSelectionWatcher(view)
    fun edit(old: String, next: String, start: Int, end: Int): String {
        check(start in 0..next.length && end in 0..next.length)
        output.clear()
        view.selectionStart=start
        view.selectionEnd=end
        watcher.beforeTextChanged(old,0,old.length,next.length)
        watcher.onTextChanged(next,0,old.length,next.length)
        return dispatchSelection(start,end)
    }
    fun select(start: Int, end: Int): String {
        output.clear()
        view.selectionStart=start
        view.selectionEnd=end
        return dispatchSelection(start,end)
    }
    private fun dispatchSelection(start: Int, end: Int): String {
        selections.onSelectionChanged(start,end)
        return drain()
    }
    fun drain():String {
        check(output.count { it.startsWith("topChange ") }<=1) { "Unexpected event sequence: "+output.map { it.substringBefore(' ') } }
        return output.joinToString("|").ifEmpty { "unchanged" }.also { output.clear() }
    }
}

class TextEvents {
    private var field: Field? = null
    fun accepts(command: String): String {
        val (tag,count) = command.removePrefix("accepts ").split(" ").map(String::toInt)
        check(tag > 0 && count >= 0)
        val active = field?.takeIf { it.tag==tag } ?: Field(tag).also { field=it }
        return active.accepts(count).toString()
    }
    fun select(command: String): String {
        val (tag,start,end) = command.removePrefix("select ").split(" ").map(String::toInt)
        check(tag>0 && start>=0 && end>=start)
        val active = field?.takeIf { it.tag==tag } ?: Field(tag).also { field=it }
        return active.select(start,end)
    }
    fun update(command: String): String {
        val (raw,start,end,before,after) = command.removePrefix("text ").split(" ")
        val tag=raw.toInt()
        check(tag>0)
        val active = field?.takeIf { it.tag==tag } ?: Field(tag).also { field=it }
        fun decode(token: String) = java.util.HexFormat.of().parseHex(token.removePrefix(":")).decodeToString()
        return active.edit(decode(before),decode(after),start.toInt(),end.toInt())
    }
}
