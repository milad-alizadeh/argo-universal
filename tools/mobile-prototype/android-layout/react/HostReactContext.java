import android.content.Context;
import com.facebook.react.bridge.*;
import com.facebook.react.bridge.queue.MessageQueueThread;
import com.facebook.react.bridge.queue.ReactQueueConfiguration;
import com.facebook.react.uimanager.events.Event;
import com.facebook.react.uimanager.events.EventDispatcher;
import com.facebook.react.uimanager.events.EventDispatcherProvider;
import com.facebook.react.uimanager.events.RCTModernEventEmitter;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;

/**
 * A React context with no JavaScript runtime in this JVM: views and shadow nodes only. Work a view
 * posts to a React queue runs on Android's main looper, and an event a view dispatches is kept
 * for the host to hand to the JavaScript process.
 */
final class HostReactContext extends ReactApplicationContext implements EventDispatcherProvider {
  /** Events views dispatched since the last drain, as [React tag, event name, JSON payload]. */
  static final List<String[]> events=new ArrayList<>();

  private static final List<UIManagerListener> listeners=new ArrayList<>();

  /** Tells the views that follow mounting, such as a scroll view holding its first row in place. */
  void mounting(){for(var listener:new ArrayList<>(listeners))listener.willMountItems(manager);}
  void mounted(){for(var listener:new ArrayList<>(listeners))listener.didMountItems(manager);}

  private static final class Queue implements MessageQueueThread {
    public boolean runOnQueue(Runnable work){UiThreadUtil.runOnUiThread(work);return true;}
    public <T> Future<T> callOnQueue(Callable<T> work){
      var result=new CompletableFuture<T>();
      UiThreadUtil.runOnUiThread(()->{
        try{result.complete(work.call());}catch(Exception e){result.completeExceptionally(e);}
      });
      return result;
    }
    public boolean isOnThread(){return true;}
    public void assertIsOnThread(){}
    public void assertIsOnThread(String message){}
    public void quitSynchronous(){}
    public boolean isIdle(){return true;}
  }

  private final UIManager manager;
  private final EventDispatcher dispatcher;

  HostReactContext(Context base){
    super(base);
    var queue=new Queue();
    initializeMessageQueueThreads(new ReactQueueConfiguration(){
      public MessageQueueThread getUIQueueThread(){return queue;}
      public MessageQueueThread getNativeModulesQueueThread(){return queue;}
      public MessageQueueThread getJSQueueThread(){return queue;}
      public void destroy(){}
    });
    dispatcher=(EventDispatcher)Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{EventDispatcher.class},(proxy,method,args)->{
      if(method.getName().equals("dispatchEvent"))keep((Event<?>)args[0]);
      return null;
    });
    manager=(UIManager)Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{UIManager.class},(proxy,method,args)->{
      switch(method.getName()){
        case "getEventDispatcher": return dispatcher;
        case "addUIManagerEventListener": listeners.add((UIManagerListener)args[0]); return null;
        case "removeUIManagerEventListener": listeners.remove(args[0]); return null;
        default:
      }
      throw none();
    });
  }

  // The event writes itself to React's emitter, as it does on a device; this one keeps what it wrote.
  private static final RCTModernEventEmitter emitter=(RCTModernEventEmitter)Proxy.newProxyInstance(
      HostReactContext.class.getClassLoader(),new Class[]{RCTModernEventEmitter.class},(proxy,method,args)->{
        if(!method.getName().equals("receiveEvent"))throw none();
        ReadableMap data=null;
        for(Object value:args)if(value instanceof ReadableMap map)data=map;
        String payload=data==null?"{}":json(data.toHashMap()).toString();
        events.add(new String[]{args[1].toString(),args[2].toString(),payload});
        System.err.println("source React event "+args[2]+" "+args[1]);
        return null;
      });

  private static Object json(Object value){
    if(value==null)return org.json.JSONObject.NULL;
    if(value instanceof ReadableMap map)return json(map.toHashMap());
    if(value instanceof ReadableArray list)return json(list.toArrayList());
    if(value instanceof java.util.Map<?,?> map){
      var object=new org.json.JSONObject();
      try{for(var entry:map.entrySet())object.put(entry.getKey().toString(),json(entry.getValue()));}
      catch(org.json.JSONException e){throw new IllegalArgumentException(e);}
      return object;
    }
    if(value instanceof List<?> list){
      var array=new org.json.JSONArray();
      for(Object item:list)array.put(json(item));
      return array;
    }
    return value;
  }

  private static void keep(Event<?> event){event.dispatchModern(emitter);}

  private static UnsupportedOperationException none(){return new UnsupportedOperationException("No React instance in the Activity JVM");}
  public <T extends JavaScriptModule> T getJSModule(Class<T> c){throw none();}
  public <T extends NativeModule> boolean hasNativeModule(Class<T> c){return false;}
  public Collection<NativeModule> getNativeModules(){throw none();}
  public <T extends NativeModule> T getNativeModule(Class<T> c){return null;}
  public NativeModule getNativeModule(String name){return null;}
  public CatalystInstance getCatalystInstance(){throw none();}
  public boolean hasActiveCatalystInstance(){return true;}
  public boolean hasActiveReactInstance(){return true;}
  public boolean hasCatalystInstance(){return false;}
  public boolean hasReactInstance(){return true;}
  public RuntimeExecutor getRuntimeExecutor(){throw none();}
  public void destroy(){}
  public void handleException(Exception e){throw new RuntimeException(e);}
  public boolean isBridgeless(){return true;}
  public JavaScriptContextHolder getJavaScriptContextHolder(){throw none();}
  public com.facebook.react.turbomodule.core.interfaces.CallInvokerHolder getJSCallInvokerHolder(){throw none();}
  public UIManager getFabricUIManager(){return manager;}
  public EventDispatcher getEventDispatcher(){return dispatcher;}
  public String getSourceURL(){return null;}
  public void registerSegment(int id,String path,Callback callback){throw none();}
}
