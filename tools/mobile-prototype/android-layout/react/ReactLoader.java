import android.view.View;
import android.view.ViewGroup;
import java.io.File;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.ArrayList;

/**
 * Loads React Android's own classes for ReactTree ahead of the Activity adapter's stand-ins of
 * the same names, which the launch path keeps. The two never exchange a React type: only views.
 */
final class ReactLoader extends URLClassLoader {
  private static final String[] OWN={"com.facebook.react.","com.facebook.yoga.","com.facebook.soloader.","com.facebook.common.","com.swmansion.","com.horcrux.","ReactTree","HostReactContext","ScreensActivity","TextState","HostRootView"};
  private static Method mount,arrange,events,targets;

  private ReactLoader(URL[] urls){super(urls,ReactLoader.class.getClassLoader());}

  @Override protected Class<?> loadClass(String name,boolean resolve)throws ClassNotFoundException {
    for(String prefix:OWN)if(name.startsWith(prefix))synchronized(getClassLoadingLock(name)){
      Class<?> found=findLoadedClass(name);
      if(found==null)found=findClass(name);
      if(resolve)resolveClass(found);
      return found;
    }
    return super.loadClass(name,resolve);
  }

  private static Method tree()throws Exception {
    var urls=new ArrayList<URL>();
    for(String entry:System.getProperty("java.class.path").split(File.pathSeparator)){
      String name=new File(entry).getName();
      if(entry.endsWith("android-compose/classes") || entry.endsWith("android-screens/classes") || entry.endsWith("android-svg/classes")
          || name.equals("compose-classes.jar") || name.equals("screens-classes.jar") || name.equals("svg-classes.jar") || name.startsWith("react-android-") || name.startsWith("fbcore-"))
        urls.add(new File(entry).toURI().toURL());
    }
    if(urls.size()!=5)throw new IllegalStateException("React Android classes missing from the class path");
    var tree=new ReactLoader(urls.toArray(URL[]::new)).loadClass("ReactTree");
    arrange=tree.getDeclaredMethod("arrange");
    events=tree.getDeclaredMethod("events");
    targets=tree.getDeclaredMethod("targets");
    var method=tree.getDeclaredMethod("mount",ViewGroup.class,String.class,int.class,int.class);
    for(var each:new Method[]{arrange,events,targets,method})each.setAccessible(true);
    return method;
  }

  private static Object call(Method method,Object... args){
    try{return method.invoke(null,args);}
    catch(InvocationTargetException e){
      throw e.getCause() instanceof RuntimeException cause?cause:new IllegalStateException(e.getCause());
    }catch(Exception e){throw new IllegalStateException(e);}
  }

  static View mount(ViewGroup parent,String tree,int width,int height){
    try{if(mount==null)mount=tree();}
    catch(Exception e){throw new IllegalStateException(e);}
    return (View)call(mount,parent,tree,width,height);
  }

  /** Lays React's views out from the frames Android reported. True when Android must lay out again. */
  static boolean arrange(){return arrange!=null && (Boolean)call(arrange);}

  /** What a person can tap in Android's own views, as a JSON array in the Compose peer's target format. */
  static String targets(){return targets==null?"[]":(String)call(targets);}

  /** The events React's views dispatched, in the record format of the Compose peer's. */
  static String events(){return events==null?"":(String)call(events);}
}
