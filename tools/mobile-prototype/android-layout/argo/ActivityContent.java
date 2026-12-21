import android.app.Activity;
import android.app.Application;
import android.os.Bundle;
import android.view.WindowBounds;
import app.argo.dev.MainActivity;
import com.android.internal.lang.System_Delegate;

/** One Android window. The Activity owns input, visibility and the entire draw traversal. */
final class ActivityContent implements ArgoHost.Content {
  private GuestWindow<MainActivity> window;

  ActivityContent() {
    System_Delegate.setBootTimeNanos(0);
    ComposeHost.clock=System.nanoTime();
  }

  public void attach(GuestWindow<MainActivity> guest) {
    window=guest;
    ComposeHost.renderer=guest.renderer;
    WindowBounds.touchMode(guest.decor);
    ComposeTree.start(guest.navigation);
    // The prototype's Activity adapter dispatches resume and pause only.
    // Map these to visible and stopped in the Compose registry.
    guest.activity.getApplication().registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks(){
      public void onActivityResumed(Activity activity){visible(activity,true);}
      public void onActivityPaused(Activity activity){visible(activity,false);}
      private void visible(Activity activity,boolean value){
        if(activity!=guest.activity)throw new IllegalStateException("Wrong Activity");
        ComposeTree.visible(value);
      }
      public void onActivityCreated(Activity a,Bundle state){}
      public void onActivityStarted(Activity a){}
      public void onActivityStopped(Activity a){}
      public void onActivitySaveInstanceState(Activity a,Bundle state){}
      public void onActivityDestroyed(Activity a){}
    });
  }

  public String command(String line)throws Exception {
    if(window.activity.getWindow()!=window.window || window.navigation.getRootView()!=window.decor ||
       window.window.getCallback()!=window.activity)
      throw new IllegalStateException("Lost Activity window");
    String result=ComposeHost.command(window.decor,window.navigation,line);
    if(line.startsWith("mount ")){
      if(window.navigation.getChildCount()!=1)throw new IllegalStateException("Expected one Expo Host");
      System.err.println("source Activity.content "+window.navigation.getChildAt(0).getClass().getName()
          +" in "+window.decor.getClass().getName());
    }
    return result;
  }
}
