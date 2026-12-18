package com.facebook.react.views.textinput

import android.text.Editable
import android.text.TextWatcher

// Copy selection at callback time into the RN context and counter adapter.
class LiveWatcher(private val editor:MountedEditor, val tag:Int) : TextWatcher {
    private val field=Field(tag)
    private var changes=0
    init {
        editor.selectionWatcher=field.selections
        editor.addTextChangedListener(this)
        editor.addTextChangedListener(field.watcher)
    }
    override fun beforeTextChanged(s:CharSequence,start:Int,count:Int,after:Int) = Unit
    override fun onTextChanged(s:CharSequence,start:Int,before:Int,count:Int) {
        field.view.selectionStart=editor.selectionStart
        field.view.selectionEnd=editor.selectionEnd
        if(!field.view.disableTextDiffing) {
            changes++
            System.err.println("source Editable delta $tag $start $before $count caret="+editor.selectionStart+","+editor.selectionEnd)
        }
    }
    override fun afterTextChanged(s:Editable) = Unit
    fun controlled(active:Boolean) {
        field.view.disableTextDiffing=active
        editor.selectionWatcher=if(active) null else field.selections
    }
    fun accepts(count:Int)=field.accepts(count)
    fun drain():String {
        val events=field.drain()
        check(changes<=1) { "Multiple text mutations in one command" }
        changes=0
        return events
    }
    fun detach(){
        editor.removeTextChangedListener(field.watcher)
        editor.selectionWatcher=null
        editor.removeTextChangedListener(this)
    }
}
