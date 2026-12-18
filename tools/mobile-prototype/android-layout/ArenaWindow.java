import android.app.Activity;
import android.view.*;

// Layoutlib supplies the Android window and callbacks. The host owns attachment
// and focus instead of registering with an OS WindowManager.
final class SearchDialog {
  final android.app.Dialog dialog;
  final ViewGroup decor;
  final ViewGroup overlay;
  final com.facebook.react.uimanager.Navigation navigation;
  final com.facebook.react.views.modal.ReactModalHostView keys;
  SearchDialog(ViewGroup overlay,Activity activity) {
    this.overlay=overlay;
    var context=overlay.getContext();
    dialog=new android.app.Dialog(context,android.R.style.Theme_Material_Light_NoActionBar_Fullscreen);
    keys=new com.facebook.react.views.modal.ReactModalHostView(dialog,activity);
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
    var content=new android.widget.FrameLayout(context);
    navigation=new com.facebook.react.uimanager.Navigation(context);
    content.addView(navigation);
    content.addView(overlay);
    dialog.setContentView(content);
    decor=(ViewGroup)dialog.getWindow().getDecorView();
    AttachInfo_Accessor.setAttachInfo(decor,null);
    layout();
    WindowBounds.focus(decor,true);
    System.err.println("source SearchDialog attached "+decor.getClass().getName());
  }

  void layout(){
    decor.measure(View.MeasureSpec.makeMeasureSpec(786,View.MeasureSpec.EXACTLY),
                  View.MeasureSpec.makeMeasureSpec(1520,View.MeasureSpec.EXACTLY));
    decor.layout(0,0,786,1520);
    WindowBounds.apply(decor);
    for(View child:new View[]{overlay,navigation}){
      int[] origin=new int[2];
      child.getLocationInWindow(origin);
      if(child.getRootView()!=decor || !child.isAttachedToWindow() ||
          child.getWidth()!=786 || child.getHeight()!=1520 ||
          origin[0]!=0 || origin[1]!=0 || dialog.getWindow().getCallback()!=dialog)
        throw new IllegalStateException("Invalid dialog content "+child+" "+java.util.Arrays.toString(origin));
    }
  }
}

