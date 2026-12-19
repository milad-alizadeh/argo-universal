import android.app.Activity;
import android.app.ActivityManager;
import android.app.Application;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.view.View;
import androidx.appcompat.app.AppCompatActivity;
import com.android.internal.policy.PhoneWindow;

/**
 * The AppCompat Activity React Native Screens needs: its fragment manager and action bar. On a
 * device it is the app's one Activity. Here the launch Activity is the prototype's adapter, which
 * is not an AppCompatActivity, so this one stands beside it: it owns no shown window and finds a
 * fragment's container in the launch Activity's content.
 */
public final class ScreensActivity extends AppCompatActivity {
  private View content;

  @Override public <T extends View> T findViewById(int id){return content.findViewById(id);}

  // The task belongs to the launch Activity.
  @Override public void setTaskDescription(ActivityManager.TaskDescription description){}

  private void set(String name,Object value)throws ReflectiveOperationException {
    var field=Activity.class.getDeclaredField(name);
    field.setAccessible(true);
    field.set(this,value);
  }

  static ScreensActivity start(Context base,View content){
    var activity=new ScreensActivity();
    activity.content=content;
    try{
      activity.attachBaseContext(base);
      var window=new PhoneWindow(base);
      window.setCallback(activity);
      activity.set("mWindow",window);
      var application=new Application();
      var attach=android.content.ContextWrapper.class.getDeclaredMethod("attachBaseContext",Context.class);
      attach.setAccessible(true);
      attach.invoke(application,base);
      activity.set("mApplication",application);
      var info=new ActivityInfo();
      info.name=ScreensActivity.class.getName();
      info.packageName=base.getPackageName();
      info.applicationInfo=base.getApplicationInfo();
      activity.set("mActivityInfo",info);
      activity.set("mComponent",new ComponentName(info.packageName,info.name));
      var fragments=Activity.class.getDeclaredField("mFragments");
      fragments.setAccessible(true);
      ((android.app.FragmentController)fragments.get(activity)).attachHost(null);
    }catch(ReflectiveOperationException e){throw new IllegalStateException(e);}
    activity.onCreate(null);
    activity.onStart();
    activity.onResume();
    // Fragments resume here, as an Activity's own launch resumes them: a screen reports its appearance once resumed.
    activity.onPostResume();
    System.err.println("source ScreensActivity "+activity.getSupportFragmentManager().getClass().getName());
    return activity;
  }
}
