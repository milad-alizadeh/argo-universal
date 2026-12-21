import android.app.Activity;
import android.view.*;
import com.android.internal.policy.PhoneWindow;
import com.facebook.react.ReactActivity;

final class GuestWindow<A extends ReactActivity> {
  final PhoneWindow window;
  final ViewGroup decor;
  final A activity;
  final LauncherTask task;
  final ViewGroup navigation;
  final LayoutlibRenderer renderer;

  GuestWindow(A activity, ViewGroup navigation,android.app.Application app) throws Exception {
    this(activity,navigation,app,false);
  }

  GuestWindow(A activity, ViewGroup navigation,android.app.Application app,boolean create) throws Exception {
    this.activity=activity;
    activity.attachHostContext(navigation.getContext());
    this.navigation=navigation;
    task=new LauncherTask(activity,app);
    window=new PhoneWindow(navigation.getContext());
    window.requestFeature(Window.FEATURE_NO_TITLE);
    var field=Activity.class.getDeclaredField("mWindow");
    field.setAccessible(true);
    field.set(activity,window);
    window.setCallback(activity);
    if(create)activity.hostCreate();
    activity.setContentView(navigation);
    decor=(ViewGroup)window.getDecorView();
    renderer=AttachInfo_Accessor.setAttachInfo(decor,null);
    navigation.getViewTreeObserver().addOnWindowFocusChangeListener(
        focused -> System.err.println("source Android ViewTreeFocus "+focused));
    layout();
    task.visibility(true);
    focus(true);
  }

  void layout() {
    decor.measure(View.MeasureSpec.makeMeasureSpec(786,View.MeasureSpec.EXACTLY),
                  View.MeasureSpec.makeMeasureSpec(LayoutHost.HEIGHT,View.MeasureSpec.EXACTLY));
    decor.layout(0,0,786,LayoutHost.HEIGHT);
    WindowBounds.apply(decor);
    int[] origin=new int[2];
    navigation.getLocationInWindow(origin);
    if(navigation.getRootView()!=decor || !navigation.isAttachedToWindow() ||
        navigation.getWidth()!=786 || navigation.getHeight()!=LayoutHost.HEIGHT ||
        origin[0]!=0 || origin[1]!=0 || window.getCallback()!=activity)
      throw new IllegalStateException("Unexpected Android content layout");
  }

  byte[] back(boolean cancel) {
    if(!activity.hasWindowFocus())return new byte[0];
    int keyboard=java.util.Arrays.stream(InputDevice.getDeviceIds()).filter(id->{
      InputDevice device=InputDevice.getDevice(id);
      return device!=null && device.isEnabled() && device.getKeyboardType()==InputDevice.KEYBOARD_TYPE_ALPHABETIC;
    }).findFirst().orElseThrow();
    var delegate=activity.hostDelegate();
    int before=delegate.backCount();
    long start=android.os.SystemClock.uptimeMillis();
    KeyEvent down=new KeyEvent(start,start,KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_BACK,0,0,keyboard,0,0,InputDevice.SOURCE_KEYBOARD);
    boolean pressed=decor.dispatchKeyEvent(down);
    if(!pressed || delegate.backCount()!=before)throw new IllegalStateException("Back down failed, targetSdk="+activity.getApplicationInfo().targetSdkVersion);
    KeyEvent up=new KeyEvent(start,android.os.SystemClock.uptimeMillis(),KeyEvent.ACTION_UP,KeyEvent.KEYCODE_BACK,0,0,keyboard,0,cancel?KeyEvent.FLAG_CANCELED:0,InputDevice.SOURCE_KEYBOARD);
    boolean released=decor.dispatchKeyEvent(up);
    int count=delegate.backCount()-before;
    System.err.println("source Activity.Back tracked="+up.isTracking()+" cancelled="+up.isCanceled()+" handled="+released+" requests="+count);
    if(!up.isTracking() || up.isCanceled()!=cancel || count!=(cancel?0:1) || (!cancel && !released))
      throw new IllegalStateException("Back dispatch mismatch");
    return java.nio.ByteBuffer.allocate(8).putDouble(cancel?0:delegate.takeBack()).array();
  }

  byte[] defaultBack(){
    if(!activity.hasWindowFocus())return new byte[0];
    int before=task.moves;
    activity.hostDelegate().defaultBack();
    if(task.moves!=before+1 || !activity.backEnabled())throw new IllegalStateException("Missing default callback");
    return new byte[]{1};
  }

  void focus(boolean value) {
    WindowBounds.focus(decor,value);
    if(activity.hasWindowFocus()!=value || navigation.hasWindowFocus()!=value)
      throw new IllegalStateException("Android navigation focus mismatch");
    for(int i=0;i<navigation.getChildCount();i++){
      View child=navigation.getChildAt(i);
      if(!child.isAttachedToWindow() || child.hasWindowFocus()!=value)
        throw new IllegalStateException("Android child focus mismatch");
    }
    System.err.println("source PhoneWindow "+decor.getClass().getName()+" "+navigation.getWidth()+"x"+navigation.getHeight()+" "+value+" "+navigation.getChildCount());
  }
}

// Local ActivityClient service for one launcher-root Activity per guest JVM.
// No binder transaction or connection to a device leaves this process.
final class LauncherTask implements java.lang.reflect.InvocationHandler {
  final ReactActivity activity;
  final android.os.Binder token=new android.os.Binder();
  int moves;
  android.app.ActivityManager.TaskDescription description;
  boolean created,resumed;
  void visibility(boolean visible){
    if(visible==resumed || activity.hasWindowFocus())throw new IllegalStateException("Invalid Activity visibility");
    activity.hostVisibility(visible);
    if(resumed!=visible)throw new IllegalStateException("Missing Android lifecycle callback");
  }
  LauncherTask(ReactActivity activity,android.app.Application app)throws Exception {
    this.activity=activity;
    var field=Activity.class.getDeclaredField("mToken");
    field.setAccessible(true);
    field.set(activity,token);
    var application=Activity.class.getDeclaredField("mApplication");
    application.setAccessible(true);
    application.set(activity,app);
    var component=Activity.class.getDeclaredField("mComponent");
    component.setAccessible(true);
    component.set(activity,new android.content.ComponentName(activity.getClass().getPackageName(),activity.getClass().getName()));
    app.registerActivityLifecycleCallbacks(new android.app.Application.ActivityLifecycleCallbacks(){
      public void onActivityResumed(Activity a){record(a,true);}
      public void onActivityPaused(Activity a){record(a,false);}
      private void record(Activity a,boolean value){
        if(a!=activity || value==resumed)throw new IllegalStateException("Unexpected Activity callback");
        resumed=value;
        System.err.println("source Activity.lifecycle "+(value?"resume":"pause"));
      }
      public void onActivityCreated(Activity a,android.os.Bundle b){
        if(a!=activity || created || b!=null)throw new IllegalStateException("Unexpected Activity creation");
        created=true;
        System.err.println("source Activity.lifecycle create");
      }
      public void onActivityStarted(Activity a){}
      public void onActivityStopped(Activity a){}
      public void onActivitySaveInstanceState(Activity a,android.os.Bundle b){}
      public void onActivityDestroyed(Activity a){}
    });
    var fragments=Activity.class.getDeclaredField("mFragments");
    fragments.setAccessible(true);
    ((android.app.FragmentController)fragments.get(activity)).attachHost(null);
    var type=android.app.IActivityClientController.class;
    var controller=java.lang.reflect.Proxy.newProxyInstance(type.getClassLoader(),new Class[]{type},this);
    android.app.ActivityClient.setActivityClientController(type.cast(controller));
  }
  public Object invoke(Object proxy,java.lang.reflect.Method method,Object[] args){
    if(args==null || args.length==0 || args[0]!=token)
      throw new UnsupportedOperationException("Unknown activity request "+method.getName());
    switch(method.getName()){
      case "setTaskDescription":
        description=new android.app.ActivityManager.TaskDescription((android.app.ActivityManager.TaskDescription)args[1]);
        return null;
      case "getTaskForActivity": return 1;
      case "onBackPressed":
        var intent=activity.getIntent();
        if(!activity.hasWindowFocus() || activity.backEnabled() || !activity.isTaskRoot() ||
            !android.content.Intent.ACTION_MAIN.equals(intent.getAction()) ||
            !intent.hasCategory(android.content.Intent.CATEGORY_LAUNCHER) ||
            android.os.Build.VERSION.SDK_INT<31)
          throw new UnsupportedOperationException("Expected focused launcher root");
        if(!activity.moveTaskToBack(false))throw new IllegalStateException("Task rejected");
        return null;
      case "moveActivityTaskToBack":
        if(!activity.hasWindowFocus() || !activity.isTaskRoot() || !Boolean.FALSE.equals(args[1]))
          throw new UnsupportedOperationException("Only the launcher root may move");
        System.err.println("source Activity.moveTaskToBack "+(++moves));
        return true;
      default: throw new UnsupportedOperationException(method.getName());
    }
  }
}
