import android.graphics.*;
import android.text.*;
import com.android.layoutlib.bridge.Bridge;
import com.android.ide.common.rendering.api.ILayoutLog;
import java.io.*;

import java.util.*;

import com.android.ide.common.rendering.api.*;
import com.android.resources.*;
import com.android.layoutlib.bridge.impl.RenderAction;
import com.facebook.react.views.textinput.MountedEditor;
import android.view.MotionEvent;
import com.android.internal.lang.System_Delegate;
import android.view.InputDevice;
import android.view.accessibility.AccessibilityNodeInfo;
import android.os.Bundle;
import com.android.ide.common.resources.*;
import com.android.ide.common.resources.configuration.FolderConfiguration;
import com.android.resources.aar.FrameworkResourceRepository;

public class Editor extends LayoutHost {
  Editor(RenderParams params){super(params);}
  GuestWindow<com.arenaclub.mobile.MainActivity> window;
  SearchDialog dialog;
  com.facebook.react.uimanager.Labels activityLabels;
  boolean foreground=true;
  void layoutTop(){
    if(dialog!=null)dialog.layout();
    else window.layout();
  }
  void layoutEditor(){
    if(dialog!=null){dialog.layout();return;}
    root.measure(exact(WIDTH),exact(HEIGHT));
    root.layout(0,0,WIDTH,HEIGHT);
    android.view.WindowBounds.apply(root);
  }
  com.facebook.react.uimanager.Navigation navigation;
  com.facebook.react.uimanager.Labels labels;
  MountedEditor field;
  android.view.inputmethod.InputConnection connection;
  int markStart(){return android.view.inputmethod.BaseInputConnection.getComposingSpanStart(field.getText());}
  int markEnd(){return android.view.inputmethod.BaseInputConnection.getComposingSpanEnd(field.getText());}
  void closeInput(){
    if(connection==null)return;
    if(markStart()>=0 && !connection.finishComposingText())throw new IllegalStateException("finishComposingText failed");
    connection.closeConnection();
    connection=null;
  }
  String input(String operation,String text){
    if(!field.hasFocus() || !field.hasWindowFocus())throw new IllegalStateException("Inactive editor");
    if(operation.equals("keyPress")){
      if(dialog==null || markStart()>=0)throw new IllegalStateException("Keyboard unavailable");
      dialog.keys.typeKey(text);
    }else if(!operation.equals("imeState")){
      if(connection==null)connection=field.onCreateInputConnection(new android.view.inputmethod.EditorInfo());
      if(connection==null)throw new IllegalStateException("Missing input connection");
      boolean ok=switch(operation){
        case "setComposingText" -> connection.setComposingText(text,1);
        case "commitText" -> connection.commitText(text,1);
        case "finishComposingText" -> connection.finishComposingText();
        default -> throw new IllegalArgumentException(operation);
      };
      if(!ok)throw new IllegalStateException(operation+" failed");
    }
    System.err.println((operation.equals("keyPress")?"source KeyEvent ":"source InputConnection ")+operation+" span="+markStart()+","+markEnd()+
        " caret="+field.getSelectionStart()+","+field.getSelectionEnd());
    return encode(java.nio.ByteBuffer.allocate(8).putInt(markStart()).putInt(markEnd()).array());
  }
  com.facebook.react.views.textinput.LiveWatcher watcher;
  IconButton button;
  long heldSince=-1;
  int heldX,heldY;
  com.facebook.react.animated.MountedOpacity opacityDriver;
  void resetOpacity(){
    opacityDriver=new com.facebook.react.animated.MountedOpacity();
    button.view().setAlpha(1f);
  }
  android.widget.FrameLayout root;
  static String decode(String s){return new String(Base64.getDecoder().decode(s.substring(1)),java.nio.charset.StandardCharsets.UTF_8);}
  static String encode(byte[] bytes){return ":"+Base64.getEncoder().encodeToString(bytes);}
  private static int exact(int pixels){
    return android.view.View.MeasureSpec.makeMeasureSpec(pixels,android.view.View.MeasureSpec.EXACTLY);
  }

  void place(int x,int y,int width,int height){
    if(width<1||width>1600||height<1||height>512)throw new IllegalArgumentException("invalid size");
    var params=new android.widget.FrameLayout.LayoutParams(width,height,android.view.Gravity.TOP|android.view.Gravity.LEFT);
    params.setMargins(x,y,0,0);
    field.setLayoutParams(params);
    layoutEditor();
  }

  private boolean dispatch(long downTime,int action,float x,float y){
    android.view.Choreographer_Delegate.sChoreographerTime=System.nanoTime();
    var event=MotionEvent.obtain(downTime,android.os.SystemClock.uptimeMillis(),action,x,y,0);
    try{
      event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
      return root.getRootView().dispatchTouchEvent(event);
    }finally{
      event.recycle();
    }
  }

  static String draw(android.view.View view,int w,int h)throws IOException {
          Bitmap bitmap=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
          view.draw(new Canvas(bitmap));
          var bytes=new ByteArrayOutputStream();
          if(!bitmap.compress(Bitmap.CompressFormat.PNG,100,bytes))throw new IOException("PNG");
          
          bitmap.recycle();
          return encode(bytes.toByteArray());
  }
  void serve() throws Exception {
    var result=init(5000);
    if(!result.isSuccess()) throw new IllegalStateException(result.getErrorMessage(),result.getException());
    getContext().setBridgeInflater(new android.view.BridgeInflater(getContext(),getContext().getLayoutlibCallback()));
    // Layoutlib normally receives clock ticks from Studio's preview driver.
    System_Delegate.setBootTimeNanos(0);
    // SessionInteractiveData adds a delta between its last two samples.
    // Hold that delta at zero and drive the frame base in host monotonic time.
    System_Delegate.setNanosTime(0);
    System_Delegate.setNanosTime(0);
    android.view.Choreographer_Delegate.sChoreographerTime=System.nanoTime();
    var input=new BufferedReader(new InputStreamReader(System.in));
    String line;
    while((line=input.readLine())!=null){
      String[] args=line.split(" ");
      String image=":";
      long start=System.nanoTime();
      android.view.Choreographer_Delegate.sChoreographerTime=start;
      if(args[0].startsWith("nav")){
        if(navigation==null){
          navigation=new com.facebook.react.uimanager.Navigation(getContext());
          labels=new com.facebook.react.uimanager.Labels(navigation);
        }
        switch(args[0]){
          case "navLaunch" -> {
            var activity=window==null?new com.arenaclub.mobile.MainActivity():window.activity;
            image=encode(com.arenaclub.mobile.Launch.options(activity,args[1].equals("1")));
            if(window==null)window=new GuestWindow<>(activity,navigation,new android.app.Application());
          }
          case "navDefaultBack" -> image=encode(window.defaultBack());
          case "navActivityBack" -> image=encode(window.back(args[1].equals("1")));
          case "navBack" -> image=encode(dialog.keys.back(Integer.parseInt(args[1])).getBytes(java.nio.charset.StandardCharsets.UTF_8));
          case "navCapture" -> {
            layoutTop();
            var top=dialog==null?window.decor:dialog.decor;
            if(dialog!=null && (field.getRootView()!=top || window.activity.hasWindowFocus()))
              throw new IllegalStateException("Wrong Search window");
            image=draw(top,WIDTH,HEIGHT);
          }
          case "navVisibility" -> {
            boolean visible=args[1].equals("1");
            if(dialog!=null && dialog.decor.hasWindowFocus())throw new IllegalStateException("Dialog still focused");
            window.task.visibility(visible);
          }
          case "navFocus" -> {
            foreground=args[1].equals("1");
            if(dialog==null)window.focus(foreground);
          }
          case "navMount" -> {
            navigation.mount(decode(args[1]));
            layoutTop();
          }
          case "navMeasure" -> image=encode(labels.measure(decode(args[1])));
          case "navLabels" -> image=encode(labels.mount(decode(args[1])));
          case "navControls" -> image=encode(navigation.controls());
          case "navClick" -> image=encode(navigation.activate(Integer.parseInt(args[1])));
          case "navNodes" -> image=encode(labels.nodes());
          case "navContact" -> image=encode(navigation.contact(Float.parseFloat(args[1]),Float.parseFloat(args[2]),args[3].equals("1")));
          default -> throw new IllegalArgumentException(args[0]);
        }
        System.out.println("0 0 0 : "+image+" "+(System.nanoTime()-start)/1000);
        continue;
      }
      switch(args[0]){
        case "drain" -> {
          if(watcher==null || watcher.getTag()!=Integer.parseInt(args[1]))throw new IllegalStateException("Lost watcher");
          image=encode(watcher.drain().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        case "accepts" -> {
          int tag=Integer.parseInt(args[1]);
          if(watcher==null || watcher.getTag()!=tag){
            if(watcher!=null)watcher.detach();
            watcher=new com.facebook.react.views.textinput.LiveWatcher(field,tag);
          }
          image=encode(new byte[]{(byte)(watcher.accepts(Integer.parseInt(args[2]))?1:0)});
        }
        case "keyPress","setComposingText","commitText","finishComposingText","imeState" ->
          image=input(args[0],args.length==2?decode(args[1]):"");
        case "mount" -> {
          closeInput();
          if(watcher!=null){watcher.detach();watcher=null;}
          field=new MountedEditor(getContext());
          field.setBackground(null);
          field.setPadding(0,0,0,0);
          field.setSingleLine(true);
          field.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,Float.parseFloat(args[5])*2);
          String family=decode(args[6]);
          if(family.matches("GTAmerica-(Regular|Medium|CompressedMedium)")){
            var dir=new File(System.getenv().getOrDefault("ARENA_ROOT","/Users/milad/Developer/arena-mobile"),"android/app/src/main/assets/fonts");
            field.setTypeface(Typeface.createFromFile(new File(dir,family+".otf")));
          }else if(!family.equals("sans-serif"))throw new IllegalArgumentException("unsupported font "+family);
          field.setTextColor(Color.parseColor(args[7]));
          field.setHintTextColor(Color.parseColor(args[8]));
          field.setGravity(android.view.Gravity.CENTER_VERTICAL|android.view.Gravity.START);
          field.setHint(decode(args[1]));
          field.setText(decode(args[2]));
          field.setSelection(field.length());
          field.setCursorVisible(false);
          field.setFocusableInTouchMode(true);
          field.setFocusable(true);
          if(root==null){
            root=new android.widget.FrameLayout(getContext());
            root.setFocusableInTouchMode(true);
            if(window==null){
              android.view.AttachInfo_Accessor.setAttachInfo(root,null);
              android.view.AttachInfo_Accessor.setHasWindowFocus(root,true);
            }else{
              window.focus(false);
              activityLabels=labels;
              dialog=new SearchDialog(root,window.activity);
              navigation=dialog.navigation;
              labels=new com.facebook.react.uimanager.Labels(navigation);
            }
            root.getViewTreeObserver().addOnWindowFocusChangeListener(
                focused->System.err.println("source Android window observer "+focused));
          } else root.removeAllViews();
          root.addView(field);
          button=new IconButton(root);
          resetOpacity();
          place(Integer.parseInt(args[9]),Integer.parseInt(args[10]),Integer.parseInt(args[3]),Integer.parseInt(args[4]));
          field.requestFocus();
          if(args.length==12 && Integer.parseInt(args[11])>0)
            watcher=new com.facebook.react.views.textinput.LiveWatcher(field,Integer.parseInt(args[11]));
        }
        case "icon" -> {
          int w=Integer.parseInt(args[3]),h=Integer.parseInt(args[4]);
          button.mount(Integer.parseInt(args[1]),Integer.parseInt(args[2]),w,h,decode(args[5]));
          layoutEditor();
          image=draw(button.view(),w,h);
          String path=System.getenv("PROBE_CAPTURE_ICON");
          if(path!=null && !new File(path).exists())
            java.nio.file.Files.writeString(java.nio.file.Path.of(path),line,java.nio.file.StandardOpenOption.CREATE_NEW);
        }
        case "opacity", "animateIcon", "stepIcon" -> {
          var view=button.view();
          boolean live=!args[0].equals("opacity");
          if(args[0].equals("animateIcon"))opacityDriver.start(line.substring(12));
          float opacity=live?opacityDriver.step(start):Float.parseFloat(args[1]);
          if(!(opacity>=0 && opacity<=1))throw new IllegalArgumentException("alpha");
          view.setAlpha(opacity);
          Bitmap crop=Bitmap.createBitmap(view.getWidth(),view.getHeight(),Bitmap.Config.ARGB_8888);
          Canvas canvas=new Canvas(crop);
          canvas.translate(-view.getLeft(),-view.getTop());
          root.draw(canvas);
          var bytes=new ByteArrayOutputStream();
          if(!crop.compress(Bitmap.CompressFormat.PNG,100,bytes))throw new IOException("PNG");
          image=encode(bytes.toByteArray());
          long sum=0;
          int[] pixels=new int[crop.getWidth()*crop.getHeight()];
          crop.getPixels(pixels,0,crop.getWidth(),0,0,crop.getWidth(),crop.getHeight());
          for(int argb:pixels)sum+=Color.alpha(argb);
          if(live){
            var packed=java.nio.ByteBuffer.allocate(21+bytes.size());
            packed.put((byte)(opacityDriver.running()?1:0)).putFloat(opacity).putLong(start).putLong(sum);
            packed.put(bytes.toByteArray());
            image=encode(packed.array());
          }else image+=" "+sum;
          crop.recycle();
        }
        case "removeIcon" -> { resetOpacity(); button.remove(); }
        case "holdIcon","releaseIcon","abortIcon" -> {
          boolean first=args[0].equals("holdIcon");
          if(first!=(heldSince<0))throw new IllegalStateException("Invalid pointer state");
          if(first){
            heldSince=android.os.SystemClock.uptimeMillis();
            heldX=Integer.parseInt(args[1]);
            heldY=Integer.parseInt(args[2]);
          }
          int action=first?MotionEvent.ACTION_DOWN:
              args[0].equals("abortIcon")?MotionEvent.ACTION_CANCEL:MotionEvent.ACTION_UP;
          boolean handled=dispatch(heldSince,action,heldX,heldY);
          android.os.Handler_Delegate.executeCallbacks(System_Delegate.nanoTime());
          image=encode(button.consume(handled,!first));
          if(!first)heldSince=-1;
        }
        case "iconUp","iconCancel","touch", "cancel" -> {
          int x=Integer.parseInt(args[1]),y=Integer.parseInt(args[2]);
          long time=android.os.SystemClock.uptimeMillis();
          // A targeted field action must not activate the modal backdrop.
          var bounds=new Rect();
          boolean inside=args[0].startsWith("icon") ||
              (field.getGlobalVisibleRect(bounds) && bounds.contains(x,y));
          boolean down=inside && dispatch(time,MotionEvent.ACTION_DOWN,x,y);
          for(int i=3;down && i<args.length;i+=2){
            x=Integer.parseInt(args[i]);
            y=Integer.parseInt(args[i+1]);
            if(!dispatch(time,MotionEvent.ACTION_MOVE,x,y))throw new IllegalStateException("Lost touch");
          }
          int end=(args[0].equals("touch") || args[0].equals("iconUp"))?MotionEvent.ACTION_UP:MotionEvent.ACTION_CANCEL;
          boolean finished=down && dispatch(time,end,x,y);
          if(args[0].startsWith("icon")){
            android.os.Handler_Delegate.executeCallbacks(System_Delegate.nanoTime());
            image=encode(button.consume(down,finished));
          }else image=encode(new byte[]{(byte)(down?1:0),(byte)(finished?1:0)});
        }
        case "node" -> {
          var node=field.createAccessibilityNodeInfo();
          var json=new org.json.JSONObject();
          var bounds=new Rect();
          node.getBoundsInScreen(bounds);
          json.put("class",node.getClassName().toString());
          json.put("focused",node.isFocused());
          json.put("editable",node.isEditable());
          json.put("enabled",node.isEnabled());
          json.put("visible",node.isVisibleToUser());
          json.put("hint",node.isShowingHintText());
          json.put("text",node.getText()==null?"":node.getText().toString());
          json.put("selection",new org.json.JSONArray().put(node.getTextSelectionStart()).put(node.getTextSelectionEnd()));
          json.put("screenBoundsPx",new org.json.JSONArray().put(bounds.left).put(bounds.top).put(bounds.right).put(bounds.bottom));
          json.put("canSelect",node.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_SELECTION));
          image=encode(json.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        case "axSelect" -> {
          Bundle range=new Bundle();
          range.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT,Integer.parseInt(args[1]));
          range.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT,Integer.parseInt(args[2]));
          boolean handled=field.performAccessibilityAction(AccessibilityNodeInfo.ACTION_SET_SELECTION,range);
          image=encode(new byte[]{(byte)(handled?1:0)});
        }
        case "windowFocus" -> {
          boolean focused=args[1].equals("1");
          boolean marked=markStart()>=0;
          if(!focused)closeInput();
          android.view.WindowBounds.focus(dialog==null?root:dialog.decor,focused);
          if(root.hasWindowFocus()!=focused || field.hasWindowFocus()!=focused)
            throw new IllegalStateException("Window focus did not propagate");
          image=encode(new byte[]{(byte)(field.hasWindowFocus()?1:0),(byte)(field.isFocused()?1:0),(byte)(marked && markStart()<0?1:0)});
        }
        case "focus" -> field.requestFocus();
        case "unmount" -> {
          closeInput();
          if(watcher!=null){watcher.detach();watcher=null;}
          root.requestFocus();
          if(dialog!=null){
            android.view.WindowBounds.focus(dialog.decor,false);
            android.view.WindowBounds.detach(dialog.decor);
            if(field.isAttachedToWindow())throw new IllegalStateException("Still attached");
            navigation=(com.facebook.react.uimanager.Navigation)window.navigation;
            labels=activityLabels;
            dialog=null;
            root=null;
            window.focus(foreground);
            System.err.println("source SearchDialog detached");
          }
        }
        case "blur" -> {closeInput(); root.requestFocus();}
        case "select" -> field.setSelection(Integer.parseInt(args[1]),Integer.parseInt(args[2]));
        case "replace" -> {
          closeInput();
          int first=Integer.parseInt(args[1]),last=Integer.parseInt(args[2]);
          if(watcher!=null)watcher.controlled(true);
          try{field.setSelection(first,last);}
          finally{if(watcher!=null)watcher.controlled(false);}
          String text=decode(args[3]);
          var connection=field.onCreateInputConnection(new android.view.inputmethod.EditorInfo());
          if(connection==null || !connection.commitText(text,1))throw new IllegalStateException("commitText failed");
          connection.closeConnection();
        }
        case "draw" -> {
          int w=Integer.parseInt(args[1]),h=Integer.parseInt(args[2]);
          if(args.length==6 && !field.getText().toString().equals(decode(args[5]))){
            closeInput();
            if(watcher!=null)watcher.controlled(true);
            try{
              field.setText(decode(args[5]));
              field.setSelection(field.length());
            } finally {
              if(watcher!=null)watcher.controlled(false);
            }
          }
          place(Integer.parseInt(args[3]),Integer.parseInt(args[4]),w,h);
          image=draw(field,w,h);
        }
        default -> throw new IllegalArgumentException(args[0]);
      }
      System.out.println((field.isFocused()?1:0)+" "+field.getSelectionStart()+" "+field.getSelectionEnd()+" "+encode(field.getText().toString().getBytes(java.nio.charset.StandardCharsets.UTF_8))+" "+image+" "+(System.nanoTime()-start)/1000);
    }
    release();
    dispose();
  }
  public static void main(String[] args) throws Exception {
    try {
      new Editor(boot(args,"arena")).serve();
    } catch(Throwable t) {
      t.printStackTrace();
      System.exit(1);
    }
    // Layoutlib starts non-daemon renderer threads for attached windows.
    System.exit(0);
  }
}
