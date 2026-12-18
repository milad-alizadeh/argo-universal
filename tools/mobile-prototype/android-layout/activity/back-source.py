"""Compile installed RN Back methods against the local host contracts."""
from pathlib import Path
import sys

src,out=map(Path,sys.argv[1:])
templates=Path(__file__).parent

def method(file,signature):
    data=(src/file).read_text()
    assert data.count(signature)==1,file
    start=data.index(signature)
    end=data.index('\n  }',start)+4
    result=data[start:end]
    assert result.count('{')==result.count('}'),file
    return result

activity=(templates/'ReactActivity.java').read_text()
(out/'ReactActivity.java').write_text(activity
    .replace('  // BACK',method('ReactActivity.java','  public void onBackPressed() {'))
    .replace('  // DEFAULT',method('ReactActivity.java','  public void invokeDefaultOnBackPressed() {')))
(out/'ActivityBack.java').write_text('''package com.facebook.react;
import java.util.Objects;
public abstract class ActivityBack {
  protected final ReactDelegate mReactDelegate;
  protected ActivityBack(ReactActivity activity){mReactDelegate=new ReactDelegate(activity);}
  public double takeBack(){ return mReactDelegate.takeBack(); }
  public void defaultBack(){ mReactDelegate.defaultBack(); }
  public int backCount(){ return mReactDelegate.getEmissions(); }
'''+method('ReactActivityDelegate.java','  public boolean onBackPressed() {')+'\n}\n')
(out/'ReactDelegate.kt').write_text((templates/'Back.kt.in').read_text()
    .replace('  // HOST',method('runtime/ReactHostImpl.kt','  override fun onBackPressed(): Boolean {'))
    .replace('  // DELEGATE',method('ReactDelegate.kt','  public fun onBackPressed(): Boolean {')))

spec=Path('android-state/Spec.kt').read_text()
(out/'BackSpec.kt').write_text('package com.facebook.fbreact.specs\nimport com.facebook.react.bridge.ReactApplicationContext\n'+
    spec[spec.index('abstract class NativeDeviceEventManagerSpec'):spec.index('abstract class NativeIntentAndroidSpec')])
