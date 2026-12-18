"""Read the native dependency boundary from cached Argo simulator builds. No launch."""
import hashlib,json,plistlib,subprocess
from pathlib import Path

def tool(*args):
    return subprocess.check_output(args,text=True,stderr=subprocess.PIPE)

def inspect(products):
    app=products/'Argo.app'
    info=plistlib.loads((app/'Info.plist').read_bytes())
    if info['CFBundleIdentifier']!='app.argo.dev':return
    binary=app/info['CFBundleExecutable']
    build=tool('xcrun','vtool','-show-build',binary)
    platform=next(line.split()[1] for line in build.splitlines() if line.strip().startswith('platform '))
    if platform!='IOSSIMULATOR':return
    libraries=[line.split()[0] for line in tool('otool','-L',binary).splitlines()[1:]]
    linked=set(tool('nm','-u',binary).splitlines())
    bindings={}
    for pod,objects in [('ExpoUI',['PickerView','ToggleView']),('ExpoGlassEffect',['GlassView'])]:
        archive=products/pod/('lib'+pod+'.a')
        symbols=tool('nm','-A','-u',archive).splitlines()
        for obj in objects:
            imports={line.split()[-1] for line in symbols if ':'+obj+'.o:' in line}
            if not imports:raise ValueError('Missing '+obj)
            bindings[obj]=sorted(s for s in imports & linked if s.startswith(
                ('_$s7SwiftUI','_OBJC_CLASS_$_UI','_OBJC_CLASS_$_CA','_OBJC_CLASS_$_NSMenu')))
    with binary.open('rb') as f:
        digest=hashlib.file_digest(f,'sha256').hexdigest()
    return dict(platform=platform,binarySHA256=digest,revision=None,
                frameworks=[lib for lib in libraries if lib.split('/')[-1] in ('SwiftUI','UIKit','AppKit')],
                sharedImports=bindings)

for products in sorted((Path.home()/'Library/Developer/Xcode/DerivedData').glob('Argo-*/Build/Products/Debug-iphonesimulator')):
    if (products/'Argo.app/Info.plist').exists():
        report=inspect(products)
        if report:print(json.dumps(report))
