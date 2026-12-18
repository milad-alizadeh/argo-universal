"""Keep Kotlin listener bodies unchanged. Fail on missing or ambiguous boundaries."""
from pathlib import Path
import sys

src,out=map(Path,sys.argv[1:3])
view=(src/'ReactModalHostView.kt').read_text()
manager=(src/'ReactModalHostManager.kt').read_text()
template=Path('android-state/Modal.kt.in').read_text()

def section(text,start,end):
    assert text.count(start)==1
    i=text.index(start)
    return text[i:text.index(end,i)]

if sys.argv[3:]:
    assert sys.argv[3:]==['--layoutlib']
    template=Path('android-layout/editor/DialogKeys.kt.in').read_text()
    template=template.replace('        // CLOSE',section(view,'    val handleCloseAction:', '    val backPressedCallback:'))
    template=template.replace('        // KEYS',section(view,'    newDialog.setOnKeyListener(', '    window.setSoftInputMode'))

out.write_text(template.replace('    // INTERFACE',section(view,'  public fun interface OnRequestCloseListener','  private companion object'))
    .replace('        // MANAGER',section(manager,'      view.onRequestCloseListener =','      view.onShowListener ='))
    .replace('        // LISTENERS',section(view,'    val handleCloseAction:', '    window.setSoftInputMode')))
