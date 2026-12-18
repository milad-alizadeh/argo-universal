"""Map upstream imports onto the private SDK. The original source stays read-only."""
from pathlib import Path
import sys, re
source,out=map(Path,sys.argv[1:])
def upstream_header(part):
    link = out / (Path(part).name + ".h")
    header = (source / (part + ".h")).resolve(strict=True)
    if link.is_symlink() and link.resolve() != header:
        link.unlink()
    if not link.exists():
        link.symlink_to(header)
    if link.resolve() != header:
        raise RuntimeError(f"Unexpected local header {link}")

for part in ("helpers/RNSViewInteractionManager","events/RNSHeaderHeightChangeEvent","events/RNSScreenViewEvent","helpers/RNSViewInteractionAware"):
    if (source/(part+".h")).exists(): upstream_header(part)
(out/"React").mkdir(exist_ok=True)
(out/"React/RCTEventDispatcherProtocol.h").write_text("#pragma once\n")
for name in ('RNSEnums.h','RNSScreen.h','RNSScreenStack.h'):
    upstream_header(Path(name).stem)
for name in ('RNSScreen.mm','RNSScreen.h','RNSScreenStack.mm','RNSScreenStack.h'):
    for include in re.findall(r'^#import [<"]([\w./+-]+)[>"]', (source/name).read_text(), re.M):
        if include in ('RNSEnums.h','RNSScreen.h','UIKit/UIKit.h'):continue
        target=(out/'cpp' if include.startswith('react/') else out)/include
        target.parent.mkdir(parents=True,exist_ok=True)
        if not target.exists():
            target.write_text('#import "Screen.h"\n')
(out/"RNSTabsScreenComponentView.h").write_text("#pragma once")
