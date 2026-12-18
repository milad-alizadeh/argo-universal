"""Compile only two installed ReactRootView methods in the window inset adapter."""
import sys
from pathlib import Path

source,template,output=map(Path,sys.argv[1:])
text=source.read_text()
parts=[]
for signature in ['    private void checkForKeyboardEvents()', '    private WritableMap createKeyboardEventPayload(']:
    assert text.count(signature)==1
    start=text.index(signature)
    stop=text.index('\n    }\n',start)+6
    parts.append(text[start:stop])
output.write_text(template.read_text().replace('  // INSERT_METHODS','\n'.join(parts)))
