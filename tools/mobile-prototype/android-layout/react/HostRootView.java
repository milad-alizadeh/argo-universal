import android.content.Context;
import android.view.MotionEvent;
import android.view.View;
import com.facebook.react.ReactRootView;
import com.facebook.react.uimanager.JSTouchDispatcher;
import com.facebook.react.uimanager.events.EventDispatcher;

/**
 * React's root view without a React instance. ReactRootView hands touches to React Native's own
 * JSTouchDispatcher only with an instance attached, so this one hands them over itself.
 */
final class HostRootView extends ReactRootView {
  private final JSTouchDispatcher touches=new JSTouchDispatcher(this);
  private final EventDispatcher dispatcher;

  HostRootView(Context context,EventDispatcher dispatcher){
    super(context);
    this.dispatcher=dispatcher;
  }

  private void send(MotionEvent event){
    int before=HostReactContext.events.size();
    touches.handleTouchEvent(event,dispatcher);
    if(event.getActionMasked()!=MotionEvent.ACTION_DOWN || HostReactContext.events.size()==before)return;
    // JavaScript cannot ask this process for a frame and wait, so the frames go ahead of the touch.
    String tag=HostReactContext.events.get(before)[0];
    View target=findViewById(Integer.parseInt(tag));
    if(target!=null)HostReactContext.events.add(before,new String[]{tag,"topMeasures",ReactTree.measures(target)});
  }

  @Override public boolean onInterceptTouchEvent(MotionEvent event){send(event);return false;}
  @Override public boolean onTouchEvent(MotionEvent event){send(event);return true;}
  @Override public void onChildStartedNativeGesture(View child,MotionEvent event){touches.onChildStartedNativeGesture(event,dispatcher);}
  @Override public void onChildEndedNativeGesture(View child,MotionEvent event){touches.onChildEndedNativeGesture(event,dispatcher);}
}
