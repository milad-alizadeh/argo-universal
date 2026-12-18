import android.content.Intent;
import android.content.res.Configuration;
import android.widget.FrameLayout;
import com.android.ide.common.rendering.api.RenderParams;
import com.facebook.react.ArgoApplication;
import app.argo.dev.MainActivity;
import java.io.*;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.function.UnaryOperator;

public class ArgoHost extends LayoutHost {
  ArgoHost(RenderParams params){super(params);}
  interface Content {
    void attach(GuestWindow<MainActivity> window);
    String command(String line)throws Exception;
  }
  void serve() throws Exception {
    var result=init(5000);
    if(!result.isSuccess())throw new IllegalStateException(result.getErrorMessage(),result.getException());
    getContext().setBridgeInflater(new android.view.BridgeInflater(getContext(),getContext().getLayoutlibCallback()));
    var thread=android.app.ActivityThread.class;
    var constructor=thread.getDeclaredConstructor();
    constructor.setAccessible(true);
    var current=thread.getDeclaredField("sCurrentActivityThread");
    current.setAccessible(true);
    if(current.get(null)!=null)throw new IllegalStateException("ActivityThread already present");
    current.set(null,constructor.newInstance());
    var activity=new MainActivity();
    var info=android.app.Activity.class.getDeclaredField("mActivityInfo");
    info.setAccessible(true);
    var description=new android.content.pm.ActivityInfo();
    description.name=activity.getClass().getName();
    description.packageName=activity.getClass().getPackageName();
    description.applicationInfo=getContext().getApplicationInfo();
    info.set(activity,description);
    var application=new ArgoApplication();
    var input=new BufferedReader(new InputStreamReader(System.in));
    GuestWindow<MainActivity> window=null;
    Content content=null;
    if("1".equals(System.getenv("PROBE_COMPOSE")))
      content=(Content)Class.forName("ActivityContent").getDeclaredConstructor().newInstance();
    UnaryOperator<String> state=null;
    String line;
    while((line=input.readLine())!=null){
      String[] args=line.split(" ");
      String reply="ok";
      switch(args[0]){
        case "state" -> {
          if(state==null)state=stateHost();
          reply=state.apply(line.substring("state ".length()));
        }
        case "launch" -> {
          if(window!=null)throw new IllegalStateException("Already launched");
          activity.setIntent(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER));
          var delegate=activity.hostDelegate();
          if(delegate.getLaunchOptions()!=null)throw new IllegalStateException("Unexpected root props");
          window=new GuestWindow<>(activity,new FrameLayout(getContext()),application,true);
          if(!window.task.created || !window.decor.getViewTreeObserver().dispatchOnPreDraw())
            throw new IllegalStateException("Expected Expo splash to veto pre-draw");
          System.err.println("source Expo splash blocked");
          if(content!=null)content.attach(window);
          reply=activity.getMainComponentName();
          System.err.println("source Argo Activity "+activity.getClass().getName()+" "+delegate.getClass().getName()+" "+reply);
        }
        case "appeared" -> {
          com.facebook.react.bridge.ReactMarker.appeared();
          if(window.decor.getViewTreeObserver().dispatchOnPreDraw())
            throw new IllegalStateException("Expo splash did not release pre-draw");
          System.err.println("source Expo splash released");
        }
        case "scale" -> {
          var change=new Configuration(activity.getResources().getConfiguration());
          change.fontScale=Float.parseFloat(args[1]);
          activity.onConfigurationChanged(change);
          reply=Double.toString(application.getReactHost().takeScale());
        }
        case "background" -> {window.focus(false);window.task.visibility(false);}
        case "foreground" -> {window.task.visibility(true);window.focus(true);}
        case "blur","focus" -> window.focus(line.equals("focus"));
        case "back","cancel" -> reply=Double.toString(java.nio.ByteBuffer.wrap(window.back(line.equals("cancel"))).getDouble());
        case "default" -> window.defaultBack();
        default -> {
          if(content==null)throw new IllegalArgumentException(args[0]);
          reply=content.command(line);
        }
      }
      System.out.println(reply);
    }
    if(state!=null)((AutoCloseable)state).close();
    release();
    dispose();
  }
  /**
   * React Native's state modules, in this JVM instead of a second one. They are compiled against
   * small stand-ins named like Android's classes, so they get a class loader that cannot see
   * the real framework beside them.
   */
  @SuppressWarnings("unchecked")
  private static UnaryOperator<String> stateHost() throws Exception {
    var jars=System.getenv("PROBE_STATE_JARS").split(":");
    var urls=new URL[jars.length];
    for(int i=0;i<jars.length;i++)urls[i]=new File(jars[i]).toURI().toURL();
    var loader=new URLClassLoader("android-state",urls,ClassLoader.getPlatformClassLoader());
    return (UnaryOperator<String>)loader.loadClass("probe.Host").getDeclaredConstructor().newInstance();
  }
  public static void main(String[] args)throws Exception {
    try{new ArgoHost(boot(args,"argo")).serve();}
    catch(Throwable t){t.printStackTrace();System.exit(1);}
    System.exit(0);
  }
}
