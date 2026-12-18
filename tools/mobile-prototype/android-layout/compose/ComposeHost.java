import android.view.*;
import android.widget.FrameLayout;
import com.android.ide.common.rendering.api.RenderParams;
import com.android.internal.lang.System_Delegate;
import java.io.*;

/** Standalone peer for the Expo UI tree: one command per line, one reply per line. */
public class ComposeHost extends LayoutHost {
  ComposeHost(RenderParams params){super(params);}
  static long clock;
  // Optional one-mount diagnostic. Keep PNG encoding out of the ordinary driver path.
  static final String traceDir=System.getenv("PROBE_FRAME_DIR");
  static boolean traceMount;
  static boolean awaitingCommit;
  static int inputTick;

  static void recordInput(ViewGroup root,int ticks){
    for(int i=0;i<ticks;i++){
      long start=System.nanoTime();
      frames(1);
      if(root.isLayoutRequested())layout(root);
      draw(root,null,true);
      recordFrame(inputTick++,System.nanoTime()-start);
    }
  }

  static void recordFrame(int index,long renderNs){
    var crop=android.graphics.Bitmap.createBitmap(screen,0,0,WIDTH,Math.min(400,HEIGHT));
    try(var out=new FileOutputStream(new File(traceDir,"frame-"+index+".png"))){
      if(!crop.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out))throw new IOException("PNG");
      System.err.println("source Android.frame "+index+" "+clock+" "+renderNs);
    }catch(IOException e){throw new UncheckedIOException(e);}
    finally{crop.recycle();}
  }

  // Layoutlib has no display. Advance a virtual 60 Hz clock without sleeping.
  static void frames(int count){
    WindowBounds.addedInTouchMode();
    for(int i=0;i<count;i++){
      clock+=16_666_667;
      System_Delegate.setNanosTime(clock);
      Choreographer_Delegate.sChoreographerTime=clock;
      android.os.Handler_Delegate.executeCallbacks(System_Delegate.nanoTime());
      Choreographer_Delegate.doFrame(clock);
    }
  }

  static void layout(ViewGroup root){
    root.measure(View.MeasureSpec.makeMeasureSpec(WIDTH,View.MeasureSpec.EXACTLY),
                 View.MeasureSpec.makeMeasureSpec(HEIGHT,View.MeasureSpec.EXACTLY));
    root.layout(0,0,WIDTH,HEIGHT);
    WindowBounds.apply(root);
  }

  static android.graphics.Bitmap screen;
  static ViewGroup shown;

  static int spec(int size,int space){
    return View.MeasureSpec.makeMeasureSpec(space,size==ViewGroup.LayoutParams.MATCH_PARENT?View.MeasureSpec.EXACTLY:View.MeasureSpec.AT_MOST);
  }

  static int left,top;
  // An optional measured keyboard occlusion in physical pixels. No keyboard pixels are drawn.
  static final int imeHeight=Integer.parseInt(System.getenv().getOrDefault("PROBE_IME_PX","0"));
  static int ime,reportedIme;
  static View dismissedEditor;
  static final boolean stepped="1".equals(System.getenv("PROBE_IME_MOTION"));
  static ImeMotion motion;

  // The host replaces the missing insets service. Use the synchronized IME
  // curve and duration from API 37 InsetsController, sampled by the driver.
  static class ImeMotion extends WindowInsetsAnimation.Callback {
    final ViewGroup content;
    WindowInsetsAnimation animation;
    int from,to,tick;
    long epoch;
    boolean pendingMount;
    String phase="idle";
    ImeMotion(ViewGroup content){
      super(DISPATCH_MODE_CONTINUE_ON_SUBTREE);
      this.content=content;
      WindowBounds.observeInsets(content,this);
    }

    void begin(ViewGroup root,int target){
      if(animation!=null)throw new IllegalStateException("Unfinished IME movement");
      from=ime;to=target;tick=0;epoch=clock;
      animation=new WindowInsetsAnimation(WindowInsets.Type.ime(),
          new android.view.animation.PathInterpolator(.2f,0,0,1),285);
      content.dispatchWindowInsetsAnimationPrepare(animation);
      WindowBounds.insets(content,STATUS_BAR,NAVIGATION_BAR,to);
      layout(root);
      content.dispatchWindowInsetsAnimationStart(animation,new WindowInsetsAnimation.Bounds(
          android.graphics.Insets.NONE,android.graphics.Insets.of(0,0,0,imeHeight)));
      sample();
    }

    void sample(){
      if(tick>0)frames(1);
      if(clock-epoch!=tick*16_666_667L)throw new IllegalStateException("Skipped IME frame");
      pendingMount=tick>0;
      long elapsed=Math.min(clock-epoch,animation.getDurationMillis()*1_000_000L);
      animation.setFraction((float)elapsed/(animation.getDurationMillis()*1_000_000L));
      int value=from+Math.round((to-from)*animation.getInterpolatedFraction());
      content.dispatchWindowInsetsAnimationProgress(WindowBounds.snapshot(STATUS_BAR,NAVIGATION_BAR,value),
          java.util.List.of(animation));
      if(ime!=value)throw new IllegalStateException("IME callback missed");
      if(animation.getFraction()==1f){
        content.dispatchWindowInsetsAnimationEnd(animation);
        animation=null;
      }
    }

    public void onPrepare(WindowInsetsAnimation a){
      if(a==animation)phase="prepare";
    }
    public WindowInsetsAnimation.Bounds onStart(WindowInsetsAnimation a,WindowInsetsAnimation.Bounds bounds){
      if(a==animation){
        if(!phase.equals("prepare"))throw new IllegalStateException("Missing prepare");
        phase="start";
        System.err.println("source IME.start "+from+" "+to);
      }
      return bounds;
    }
    public WindowInsets onProgress(WindowInsets insets,java.util.List<WindowInsetsAnimation> running){
      if(animation!=null && running.contains(animation)){
        if(!phase.equals("start") && !phase.equals("progress"))throw new IllegalStateException("Missing start");
        phase="progress";
        ime=insets.getInsets(WindowInsets.Type.ime()).bottom;
        System.err.println("source IME.progress "+tick+" "+animation.getFraction()+" "+ime+" "+clock);
      }
      return insets;
    }
    public void onEnd(WindowInsetsAnimation a){
      if(a==animation){
        if(!phase.equals("progress") || ime!=to)throw new IllegalStateException("Incomplete IME");
        phase="end";
        System.err.println("source IME.end "+ime);
      }
    }
  }

  static void updateIme(ViewGroup root,ViewGroup content){
    var dialog=WindowBounds.above(root);
    var focused=(dialog==null?root:dialog).findFocus();
    if(focused!=dismissedEditor)dismissedEditor=null;
    int next=focused!=null && dismissedEditor==null && focused.onCheckIsTextEditor() ? imeHeight : 0;
    if(stepped && motion!=null && motion.animation!=null){
      if(next!=motion.to)throw new IllegalStateException("Unsupported IME interruption");
      return;
    }
    if(next==ime)return;
    if(next<0 || next>=HEIGHT-STATUS_BAR)throw new IllegalArgumentException("Invalid keyboard height");
    if(stepped){
      if(dialog!=null)throw new IllegalStateException("Stepped IME requires Activity focus");
      if(motion==null)motion=new ImeMotion(content);
      motion.begin(root,next);
      return;
    }
    ime=next;
    WindowBounds.insets(content,STATUS_BAR,NAVIGATION_BAR,ime);
    if(dialog!=null)place(dialog);
    settle(root,6);
  }

  /*
   * A window above the Activity's, such as a Dialog's. ViewRootImpl.measureHierarchy sizes a
   * wrap-content window: the preferred dialog width first, wider only if the content is cut.
   * The window manager then centres it; the decor stays at its window's origin.
   */
  static void place(ViewGroup window){
    var params=(WindowManager.LayoutParams)window.getLayoutParams();
    int available=ime>0?HEIGHT-ime-STATUS_BAR:HEIGHT;
    int height=spec(params.height,available);
    int width=window.getResources().getDimensionPixelSize(com.android.internal.R.dimen.config_prefDialogWidth);
    if(params.width!=ViewGroup.LayoutParams.WRAP_CONTENT || width>=WIDTH)width=WIDTH;
    for(int step=0;;step++){
      window.measure(spec(params.width,width),height);
      if(width==WIDTH || (window.getMeasuredWidthAndState()&View.MEASURED_STATE_TOO_SMALL)==0)break;
      width=step==0?(width+WIDTH)/2:WIDTH;
    }
    left=(WIDTH-window.getMeasuredWidth())/2;
    top=(ime>0?STATUS_BAR:0)+(available-window.getMeasuredHeight())/2;
    window.layout(0,0,window.getMeasuredWidth(),window.getMeasuredHeight());
    // Compose measures a Dialog empty until its first composition.
    if(window.getWidth()>0 && window.getHeight()>0)WindowBounds.apply(window);
  }

  // Window focus follows the topmost window, as the window manager moves it.
  static void order(ViewGroup root,ViewGroup top){
    if(top==shown)return;
    shown=top;
    WindowBounds.focus(root,top==null);
    if(top==null)return;
    place(top);
    WindowBounds.touchMode(top);
    WindowBounds.focus(top,true);
    System.err.println("source window above "+top.getWidth()+"x"+top.getHeight()+" at "+left+","+ComposeHost.top);
  }

  static LayoutlibRenderer renderer;
  private static boolean surface;

  /*
   * The Activity's window goes through Android's hardware drawing path, display lists and all, as
   * on a phone: a plain Canvas would leave out the shadow of every raised view.
   */
  static void drawWindow(ViewGroup root){
    if(!surface){
      renderer.setup(WIDTH,HEIGHT,root);
      surface=true;
    }
    // Display lists recorded before the plain draws are stale.
    renderer.invalidateRoot();
    renderer.draw(java.util.List.of(root));
    var pixels=renderer.getBuffer();
    if(pixels==null)throw new IllegalStateException("No Android frame");
    if(renderer.getRowStride()!=WIDTH*4)throw new IllegalStateException("Android frame stride "+renderer.getRowStride());
    pixels.rewind();
    screen.copyPixelsFromBuffer(pixels);
    renderer.releaseBuffer();
  }

  // Frames before the last are drawn the cheap way: they only let Compose do its pending work.
  static void draw(ViewGroup root,ViewGroup top,boolean shown){
    var canvas=new android.graphics.Canvas(screen);
    if(shown)drawWindow(root);
    // As on a phone, a window that nothing invalidated is not drawn again.
    else if(root.isDirty())root.draw(canvas);
    if(top==null || !shown && !top.isDirty())return;
    var params=(WindowManager.LayoutParams)top.getLayoutParams();
    if((params.flags&WindowManager.LayoutParams.FLAG_DIM_BEHIND)!=0)
      canvas.drawColor(android.graphics.Color.argb(Math.round(params.dimAmount*255),0,0,0));
    canvas.translate(left,ComposeHost.top);
    top.draw(canvas);
  }

  // A display traverses after each frame: layout when requested, then draw what is dirty.
  // Compose runs pending measure work from its draw pass, so skipping draws stalls animations.
  static void settle(ViewGroup root){settle(root,48);}

  static void settle(ViewGroup root,int count){
    if(screen==null)screen=android.graphics.Bitmap.createBitmap(WIDTH,HEIGHT,android.graphics.Bitmap.Config.ARGB_8888);
    boolean record=traceMount;
    traceMount=false;
    for(int i=0;i<count;i++){
      long start=record?System.nanoTime():0;
      frames(1);
      if(i==0 || root.isLayoutRequested())layout(root);
      var top=WindowBounds.above(root);
      order(root,top);
      if(top!=null && (top.isLayoutRequested() || top.getWidth()==0))place(top);
      draw(root,top,record || i==count-1);
      if(record)recordFrame(i,System.nanoTime()-start);
    }
  }

  static boolean touch(ViewGroup root,int x,int y){
    var top=WindowBounds.above(root);
    if(top!=null){root=top;x-=left;y-=ComposeHost.top;}
    if(!root.hasWindowFocus()) throw new IllegalStateException("Inactive Compose input");
    boolean record=traceDir!=null && new File(traceDir,"next-mount").isFile();
    inputTick=-6;
    long down=android.os.SystemClock.uptimeMillis();
    boolean handled=true;
    for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
      var event=MotionEvent.obtain(down,android.os.SystemClock.uptimeMillis(),action,x,y,0);
      event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
      handled&=root.dispatchTouchEvent(event);
      event.recycle();
      if(record)recordInput(root,3);
      else frames(3);
    }
    return handled;
  }

  // Sends a keyboard's text, or its action key, through the focused view's own input connection.
  static boolean type(ViewGroup root,String[] args){
    var top=WindowBounds.above(root);
    View focused=(top==null?root:top).findFocus();
    if(focused==null || !focused.onCheckIsTextEditor())return false;
    var info=new android.view.inputmethod.EditorInfo();
    var input=focused.onCreateInputConnection(info);
    if(input==null)return false;
    boolean sent;
    if(args[0].equals("edit")){
      String[] edit=args[1].split(" ",3);
      int start=Integer.parseInt(edit[0]),end=Integer.parseInt(edit[1]);
      if(start<0 || end<start || !focused.hasWindowFocus())return false;
      if(edit.length==2 || edit[2].isEmpty()){
        sent=input.setSelection(end,end) && input.deleteSurroundingText(end-start,0);
      }else{
        sent=input.setSelection(start,end) && input.commitText(edit[2],1);
      }
    }else if(args[0].equals("enter")){
      sent=input.performEditorAction(info.imeOptions&android.view.inputmethod.EditorInfo.IME_MASK_ACTION);
    }else sent=input.commitText(args[1],1);
    System.err.println("source InputConnection "+args[0]+" "+focused.getClass().getName());
    return sent;
  }

  // The Back key, to the window above the Activity's when there is one.
  static boolean windowBack(ViewGroup root){
    var top=WindowBounds.above(root);
    if(top==null)return false;
    boolean record=traceDir!=null && new File(traceDir,"next-mount").isFile();
    inputTick=-6;
    long down=android.os.SystemClock.uptimeMillis();
    for(int action:new int[]{KeyEvent.ACTION_DOWN,KeyEvent.ACTION_UP})
      top.dispatchKeyEvent(new KeyEvent(down,android.os.SystemClock.uptimeMillis(),action,KeyEvent.KEYCODE_BACK,0));
    return true;
  }

  static void capture(String file)throws IOException {
    try(var out=new FileOutputStream(file)){
      if(!screen.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out))throw new IOException("PNG");
    }
  }

  void serve()throws Exception {
    var result=init(5000);
    if(!result.isSuccess())throw new IllegalStateException(result.getErrorMessage(),result.getException());
    System_Delegate.setBootTimeNanos(0);
    clock=System.nanoTime();
    var root=new FrameLayout(getContext());
    ComposeTree.start(root);
    renderer=AttachInfo_Accessor.setAttachInfo(root,null);
    WindowBounds.touchMode(root);
    layout(root);
    WindowBounds.focus(root,true);
    var input=new BufferedReader(new InputStreamReader(System.in));
    String line;
    while((line=input.readLine())!=null){
      System.out.println(command(root,root,line));
    }
    release();
    dispose();
  }

  // Only the window root measures, draws and dispatches touch. Expo owns its subtree.
  static String command(ViewGroup root,ViewGroup content,String line)throws IOException {
      String[] args=line.split(" ",2);
      String reply="ok";
      switch(args[0]){
        case "mount" -> {
          traceMount=traceDir!=null && new File(traceDir,"next-mount").delete();
          View child=ReactLoader.mount(content,args[1],WIDTH,HEIGHT);
          if(child.getRootView()!=root || !child.isAttachedToWindow())
            throw new IllegalStateException("Detached Compose host");
          // Screens attaches a page in its first frame. A header that attaches again has dropped its insets.
          // A queued view event returns directly to the controlled component.
          // Its first traversal belongs to the next display tick.
          // During stepped motion the driver advances Choreographer once.
          // Mount the corresponding React layout at that same display time.
          if(motion!=null && (motion.animation!=null || motion.pendingMount)){
            awaitingCommit=false;
            WindowBounds.insets(content,STATUS_BAR,NAVIGATION_BAR,motion.to);
            layout(root);
            for(int pass=0;pass<4 && ReactLoader.arrange();pass++)layout(root);
            draw(root,null,true);
            motion.pendingMount=false;
            break;
          }
          if(!awaitingCommit)frames(1);
          awaitingCommit=false;
          if(STATUS_BAR>0)WindowBounds.insets(content,STATUS_BAR,NAVIGATION_BAR,motion==null?ime:motion.to);
          settle(root);
          // A screen and a header size themselves in Android's layout; Yoga then lays out inside them.
          for(int pass=0;pass<4 && ReactLoader.arrange();pass++)settle(root,6);
          // Compose takes keyboard focus while it attaches; a phone has none, unless a text input asked for it.
          if(root.findFocus()!=null && !root.findFocus().onCheckIsTextEditor()){WindowBounds.touchMode(root);settle(root);}
        }
        case "background", "foreground", "blur", "focus" -> {
          if(root!=content)throw new IllegalStateException("Focus belongs to the Activity");
          boolean focused=args[0].equals("foreground") || args[0].equals("focus");
          if(!focused) WindowBounds.focus(root,false);
          if(args[0].equals("background") || args[0].equals("foreground"))
            reply=ComposeTree.visible(focused);
          if(focused) {
            WindowBounds.focus(root,true);
            settle(root);
          }
          if(root.hasWindowFocus()!=focused) throw new IllegalStateException("Compose focus mismatch");
          System.err.println("source Compose focus "+root.hasWindowFocus());
        }
        case "touch" -> {
          String[] point=args[1].split(" ");
          reply=Boolean.toString(touch(root,Integer.parseInt(point[0]),Integer.parseInt(point[1])));
          if(ComposeTree.hasViewEvents() && WindowBounds.above(root)==null){
            awaitingCommit=true;
            System.err.println("source Android.handoff "+clock);
            break;
          }
          settle(root);
          for(int pass=0;pass<4 && ReactLoader.arrange();pass++)settle(root,6);
        }
        case "type", "edit", "enter" -> {
          reply=Boolean.toString(type(root,args));
          settle(root);
          for(int pass=0;pass<4 && ReactLoader.arrange();pass++)settle(root,6);
        }
        case "imeStep" -> {
          if(motion==null || motion.animation==null)return "idle";
          motion.tick++;
          motion.sample();
        }
        case "windowBack" -> {
          if(ime>0){
            var dialog=WindowBounds.above(root);
            dismissedEditor=(dialog==null?root:dialog).findFocus();
            updateIme(root,content);
            System.err.println("source IME consumed Back");
            reply="true";
          }else reply=Boolean.toString(windowBack(root));
          if(reply.equals("true") && (motion==null || motion.animation==null))settle(root);
        }
        case "events" -> reply=ComposeTree.drain();
        case "eventLines" -> {
          if(imeHeight!=0)updateIme(root,content);
          String compose=ComposeTree.drainLines(),react=ReactLoader.events();
          // React's root view saw the touch before the Compose view under it answered.
          reply=compose.isEmpty() || react.isEmpty()?react+compose:react+"\u001e"+compose;
          if(reportedIme!=ime){
            reportedIme=ime;
            reply+=(reply.isEmpty()?"":"\u001e")+"0 onImeInset "+(stepped?"["+ime+","+imeHeight+"]":ime);
            System.err.println("source WindowInsets.ime "+ime);
          }
        }
        case "targets" -> {
          var top=WindowBounds.above(root);
          if(top!=null){
            // The dimmed space above the window, where a touch falls outside it.
            String inside=ComposeTree.targets(top,left,ComposeHost.top);
            String outside="{\"texts\":[\"Outside\"],\"role\":\"Outside\",\"state\":\"\",\"selected\":null,\"enabled\":true,\"bounds\":[0,0,"+WIDTH+","+ComposeHost.top+"]}";
            reply=inside.equals("[]")?"["+outside+"]":"["+outside+","+inside.substring(1);
          }
          else{
            // Compose's targets, then the ones in Android's own views.
            String compose=ComposeTree.targets(content,0,0),android=ReactLoader.targets();
            reply=android.equals("[]")?compose:compose.equals("[]")?android
                :compose.substring(0,compose.length()-1)+","+android.substring(1);
          }
          if(imeHeight>0){
            String node="{\"role\":\"Ime\",\"texts\":[\"Keyboard inset\",\""+ime+"\"]}";
            if(motion!=null){
              String state=(motion.to>0?"show":"hide")+"-"+motion.tick+"-"+motion.phase;
              node=node.substring(0,node.length()-1)+",\"motion\":\""+state+"\"}";
            }
            reply=reply.equals("[]")?"["+node+"]":"["+node+","+reply.substring(1);
          }
        }
        case "colors" -> {
          String[] seed=args[1].split(" ");
          reply=ComposeTree.colors(seed[0],seed[1].equals("dark"));
        }
        case "capture" -> capture(args[1]);
        default -> throw new IllegalArgumentException(args[0]);
      }
      return reply;
  }

  public static void main(String[] args){
    try{new ComposeHost(boot(args,"compose")).serve();}
    catch(Throwable t){t.printStackTrace();System.exit(1);}
    System.exit(0);
  }
}
