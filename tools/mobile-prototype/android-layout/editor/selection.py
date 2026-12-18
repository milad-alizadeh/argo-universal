"""Compile the installed RN selection override on the Layoutlib editor."""
from pathlib import Path
import sys
source=Path(sys.argv[1]).read_text()
start=source.index('  override fun onSelectionChanged(selStart: Int, selEnd: Int) {')
method=source[start:source.index('\n  }',start)+4]
assert 'selectionWatcher?.onSelectionChanged(selStart, selEnd)' in method
Path(sys.argv[2]).write_text("""package com.facebook.react.views.textinput

import android.content.Context
import android.widget.EditText
import com.facebook.common.logging.FLog

class MountedEditor(context:Context): EditText(context,null,0) {
  private val DEBUG_MODE=false
  private val TAG="MountedEditor"
  internal var selectionWatcher:SelectionWatcher?=null
""" + method + "\n}\n")
