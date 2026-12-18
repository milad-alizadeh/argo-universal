package com.facebook.react;

// Minimal RN activity API. Forward window callbacks to the Android Activity implementation.
public abstract class ReactActivity extends android.app.Activity {
  public final void attachHostContext(android.content.Context context) { attachBaseContext(context); }
  public final void hostCreate(){onCreate(null);}
  public final void hostVisibility(boolean visible){
    if(visible)onResume(); else onPause();
  }
  @Override public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    System.err.println("source Activity.onWindowFocusChanged "+focused);
  }
  @Override public boolean dispatchTouchEvent(android.view.MotionEvent event) {
    if (!hasWindowFocus()) return false;
    System.err.println("source Activity.dispatchTouchEvent "+event.getActionMasked());
    return super.dispatchTouchEvent(event);
  }
  private ReactActivityDelegate mDelegate;
  public final ReactActivityDelegate hostDelegate(){
    if(mDelegate==null)mDelegate=createReactActivityDelegate();
    return mDelegate;
  }
  // BACK
  public abstract String getMainComponentName();
  public abstract ReactActivityDelegate createReactActivityDelegate();
  // AndroidX dispatcher registration is absent. Only the installed default
  // handler's temporary suppression of the RN callback is supported.
  private static final class Callback {
    boolean enabled=true;
    void setEnabled(boolean value){
      if(enabled==value)throw new IllegalStateException("Unbalanced Back callback");
      enabled=value;
    }
  }
  private final Callback mBackPressedCallback=new Callback();
  public boolean backEnabled(){return mBackPressedCallback.enabled;}
  // DEFAULT
}
