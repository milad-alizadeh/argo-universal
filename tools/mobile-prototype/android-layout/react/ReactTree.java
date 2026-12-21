import android.content.Context;
import android.text.Spanned;
import android.view.View;
import android.view.ViewGroup;
import com.facebook.react.ReactRootView;
import com.facebook.react.bridge.JavaOnlyArray;
import com.facebook.react.bridge.JavaOnlyMap;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.internal.AndroidChoreographerProvider;
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags;
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsForTests;
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsOverrides_RNOSS_Stable_Android;
import com.facebook.react.modules.core.ReactChoreographer;
import com.facebook.react.touch.JSResponderHandler;
import com.facebook.react.uimanager.DisplayMetricsHolder;
import com.facebook.react.uimanager.LayoutShadowNode;
import com.facebook.react.uimanager.ReactStylesDiffMap;
import com.facebook.react.uimanager.StateWrapper;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.uimanager.ViewGroupManager;
import com.facebook.react.uimanager.ViewManager;
import com.facebook.react.views.scroll.ReactHorizontalScrollContainerViewManager;
import com.facebook.react.views.scroll.ReactHorizontalScrollViewManager;
import com.facebook.react.views.scroll.ReactScrollViewManager;
import com.facebook.react.views.text.ReactTextView;
import com.facebook.react.views.text.ReactTextViewManager;
import com.facebook.react.views.text.TextLayoutManager;
import com.facebook.react.views.text.internal.span.ReactTagSpan;
import com.facebook.react.views.textinput.ReactEditText;
import com.facebook.react.views.textinput.ReactTextInputManager;
import com.facebook.react.views.view.ReactViewManager;
import com.facebook.yoga.YogaMeasureOutput;
import com.horcrux.svg.SvgPackage;
import com.swmansion.rnscreens.ScreenStackHeaderConfigViewManager;
import com.swmansion.rnscreens.ScreenStackHeaderSubviewManager;
import com.swmansion.rnscreens.ScreenStackViewManager;
import com.swmansion.rnscreens.ScreenViewManager;
import com.swmansion.rnscreens.SearchBarManager;
import java.lang.reflect.Method;
import java.util.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * React Native's views, mounted by React Android itself: each view's own view manager creates it
 * and sets its props, and its shadow node gives the style to Yoga. A node is
 * [view name, React tag, props, children]; a HostView node is Expo UI's and Yoga places it.
 * React Native Screens' stack, screens and header are sized by Android, as on a device: a screen
 * and a header report their frames as state, and Yoga lays their children out inside them.
 */
@SuppressWarnings({"unchecked","rawtypes"})
final class ReactTree {
  private static final String STACK="RNSScreenStack",SCREEN="RNSScreen",HEADER="RNSScreenStackHeaderConfig",
      SUBVIEW="RNSScreenStackHeaderSubview",TEXT="RCTText",INPUT="AndroidTextInput",
      SCROLL="RCTScrollView";

  // react-native-svg's views under its Svg, which places and draws them itself.
  private static boolean drawn(String name){return name.startsWith("RNSVG") && !name.equals("RNSVGSvgViewAndroid");}

  private static final class Mounted {
    final String name;
    final LayoutShadowNode shadow=new LayoutShadowNode();
    final ViewManager manager;
    final List<Integer> children=new ArrayList<>();
    final Map<String,String> props=new HashMap<>();
    View view;
    String text="";
    // The last command from JavaScript this view ran.
    int command;
    TextState paragraph;
    // The Texts inside this one that React made pressable.
    final Set<Integer> links=new HashSet<>();
    // The frame JavaScript was last told, in dp.
    String layout="";
    // The frame the native view last reported, as the library's shadow node would receive it.
    JavaOnlyMap state;
    Mounted(String name,ViewManager manager){this.name=name;this.manager=manager;}
  }

  private static final Map<Integer,Mounted> mounted=new HashMap<>();
  private static final Map<String,ViewManager> managers=new HashMap<>();
  private static final SvgPackage svg=new SvgPackage();
  private static final JSResponderHandler responder=new JSResponderHandler();
  private static ThemedReactContext themed;
  private static HostReactContext react;
  private static Context hostContext;
  private static ReactRootView rootView;
  private static Method textUpdate;
  private static Mounted root;
  private static int width,height;
  private static String sizes="";
  // The views JavaScript waits to be told the frames of.
  private static final Set<Integer> asked=new LinkedHashSet<>();

  // React Native's stable release flags, read here without its C++ flag store.
  private static void start(ViewGroup parent)throws ReflectiveOperationException {
    hostContext=parent.getContext();
    ReactNativeFeatureFlagsForTests.INSTANCE.setUp();
    ReactNativeFeatureFlags.override(new ReactNativeFeatureFlagsOverrides_RNOSS_Stable_Android());
    DisplayMetricsHolder.initDisplayMetrics(hostContext);
    ReactChoreographer.initialize(AndroidChoreographerProvider.getInstance());
    var activity=ScreensActivity.start(hostContext,parent);
    react=new HostReactContext(activity);
    themed=new ThemedReactContext(react,activity,"main",1);
    rootView=new HostRootView(activity,react.getEventDispatcher());
    parent.removeAllViews();
    parent.addView(rootView,new ViewGroup.LayoutParams(-1,-1));
    managers.put("View",new ReactViewManager());
    managers.put(TEXT,new ReactTextViewManager());
    managers.put(INPUT,new ReactTextInputManager());
    managers.put(SCROLL,new ReactScrollViewManager());
    managers.put("AndroidHorizontalScrollView",new ReactHorizontalScrollViewManager());
    managers.put("AndroidHorizontalScrollContentView",new ReactHorizontalScrollContainerViewManager());
    managers.put(STACK,new ScreenStackViewManager());
    managers.put(SCREEN,new ScreenViewManager());
    managers.put(HEADER,new ScreenStackHeaderConfigViewManager());
    managers.put("RNSSearchBar",new SearchBarManager());
    managers.put(SUBVIEW,new ScreenStackHeaderSubviewManager());
    textUpdate=ReactTextViewManager.class.getDeclaredMethod("getReactTextUpdate",
        ReactTextView.class,ReactStylesDiffMap.class,com.facebook.react.common.mapbuffer.MapBuffer.class);
    textUpdate.setAccessible(true);
    var names=new TreeSet<String>();
    for(var manager:managers.values())names.add(manager.getClass().getName());
    System.err.println("source ReactTree "+String.join(" ",names)+" "+LayoutShadowNode.class.getName());
  }

  private static Object bridge(Object value)throws JSONException {
    if(value==JSONObject.NULL)return null;
    if(value instanceof JSONObject object){
      var map=new JavaOnlyMap();
      for(String key:object.keySet())put(map,key,bridge(object.get(key)));
      return map;
    }
    if(value instanceof JSONArray array){
      var list=new JavaOnlyArray();
      for(int i=0;i<array.length();i++){
        Object item=bridge(array.get(i));
        if(item instanceof Number n)list.pushDouble(n.doubleValue());
        else if(item instanceof String s)list.pushString(s);
        else if(item instanceof Boolean b)list.pushBoolean(b);
        else if(item instanceof JavaOnlyMap m)list.pushMap(m);
        else if(item instanceof JavaOnlyArray a)list.pushArray(a);
        else list.pushNull();
      }
      return list;
    }
    return value;
  }

  private static void put(JavaOnlyMap map,String key,Object value){
    if(value==null)map.putNull(key);
    else if(value instanceof Integer n)map.putInt(key,n);
    else if(value instanceof Number n)map.putDouble(key,n.doubleValue());
    else if(value instanceof String s)map.putString(key,s);
    else if(value instanceof Boolean b)map.putBoolean(key,b);
    else if(value instanceof JavaOnlyMap m)map.putMap(key,m);
    else map.putArray(key,(JavaOnlyArray)value);
  }

  // The props that changed: a key the last props had and these lack is reset.
  private static JavaOnlyMap diff(Mounted node,JSONObject props)throws JSONException {
    var map=new JavaOnlyMap();
    for(var old=node.props.keySet().iterator();old.hasNext();){
      String key=old.next();
      if(!props.has(key)){map.putNull(key);old.remove();}
    }
    for(String key:props.keySet()){
      String value=props.get(key).toString();
      if(value.equals(node.props.put(key,value)))continue;
      put(map,key,bridge(props.get(key)));
    }
    return map;
  }

  private static StateWrapper state(Mounted node){
    return new StateWrapper(){
      public com.facebook.react.common.mapbuffer.ReadableMapBuffer getStateDataMapBuffer(){return null;}
      public com.facebook.react.bridge.ReadableNativeMap getStateData(){return null;}
      public void updateState(WritableMap map){node.state=(JavaOnlyMap)map;}
      public void destroyState(){}
    };
  }

  private static Mounted reconcile(JSONArray json,Set<Integer> seen)throws Exception {
    String name=json.getString(0);
    int tag=json.getInt(1);
    JSONObject props=json.getJSONObject(2);
    boolean host=name.equals("HostView");
    ViewManager manager=managers.get(name);
    if(manager==null && name.startsWith("RNSVG")){
      manager=svg.createViewManager(react,name);
      managers.put(name,manager);
      System.err.println("source ReactTree "+manager.getClass().getName());
    }
    if(!host && manager==null)throw new IllegalArgumentException("No React Android view mounted for "+name);
    seen.add(tag);
    Mounted node=mounted.get(tag);
    boolean created=node==null;
    if(created){
      node=new Mounted(name,manager);
      node.shadow.setReactTag(tag);
      node.shadow.setViewClassName(host?"ExpoUIHostView":manager.getName());
      node.shadow.setThemedContext(themed);
      mounted.put(tag,node);
    }
    if(host){
      JSONObject style=props.optJSONObject("style");
      node.shadow.updateProperties(new ReactStylesDiffMap(diff(node,style==null?new JSONObject():style)));
      props.remove("style");
      node.view=ComposeTree.host(hostContext,json.toString());
      node.view.setId(tag);
      return node;
    }
    var commands=(JSONArray)props.remove("commands");
    var changes=diff(node,props);
    var update=new ReactStylesDiffMap(changes);
    if(!drawn(name))node.shadow.updateProperties(update);
    else if(created){
      // As the library's C++ shadow node does: each fills its parent, whatever its SVG size says.
      node.shadow.setPositionType(com.facebook.yoga.YogaPositionType.ABSOLUTE);
      for(int edge=com.facebook.react.uimanager.Spacing.LEFT;edge<=com.facebook.react.uimanager.Spacing.BOTTOM;edge++)node.shadow.setPosition(edge,0f);
    }
    if(created)node.view=manager.createView(tag,themed,update,name.startsWith("RNS") || name.endsWith("ScrollView")?state(node):null,responder);
    else if(changes.toHashMap().size()>0)manager.updateProperties(node.view,update);
    if(name.equals(INPUT)){
      if(created)themePadding(node);
      input(node,json);
    }else if(name.equals(TEXT))text(node,json);
    else children(node,json.getJSONArray(3),seen);
    if(commands!=null)run(node,commands);
    return node;
  }

  // React Native's component descriptor gives an input the theme's padding where its style sets none.
  private static void themePadding(Mounted node){
    var view=node.view;
    int[] edges={com.facebook.react.uimanager.Spacing.START,com.facebook.react.uimanager.Spacing.TOP,
        com.facebook.react.uimanager.Spacing.END,com.facebook.react.uimanager.Spacing.BOTTOM};
    int[] sizes={view.getPaddingStart(),view.getPaddingTop(),view.getPaddingEnd(),view.getPaddingBottom()};
    for(int i=0;i<4;i++)node.shadow.setDefaultPadding(edges[i],sizes[i]);
  }

  private static void measured(Mounted node){
    node.shadow.setMeasureFunction((yoga,w,wm,h,hm)->{
      long size=TextLayoutManager.measureText(themed.getAssets(),node.paragraph.string,node.paragraph.paragraph,w,wm,h,hm,null,null,null);
      float density=DisplayMetricsHolder.getScreenDisplayMetrics().density;
      return YogaMeasureOutput.make(YogaMeasureOutput.getWidth(size)*density,YogaMeasureOutput.getHeight(size)*density);
    });
  }

  private static TextState paragraph(JSONObject props,int tag,String text)throws JSONException {
    var children=new JSONArray();
    if(!text.isEmpty())children.put(new JSONArray().put("RCTRawText").put(0).put(new JSONObject().put("text",text)).put(new JSONArray()));
    return new TextState(new JSONArray().put(INPUT).put(tag).put(props).put(children));
  }

  /*
   * An input's text reaches it as state, as React Native's C++ sends it, and is ignored when the
   * person has typed since. An empty input is measured by its placeholder, or by one letter.
   */
  private static void input(Mounted node,JSONArray json)throws Exception {
    JSONObject props=json.getJSONObject(2);
    if(json.getJSONArray(3).length()>0)throw new IllegalArgumentException("No text peer for children of a TextInput");
    String content=props.toString();
    if(content.equals(node.text))return;
    if(node.paragraph==null)measured(node);
    node.text=content;
    int tag=json.getInt(1);
    String text=props.optString("text",""),hint=props.optString("placeholder","");
    node.paragraph=paragraph(props,tag,!text.isEmpty()?text:!hint.isEmpty()?hint:"I");
    node.shadow.dirty();
    var all=new JavaOnlyMap();
    for(String key:props.keySet())put(all,key,bridge(props.get(key)));
    var state=((com.facebook.react.common.mapbuffer.WritableMapBuffer)paragraph(props,tag,text).state())
        .put(3,props.optInt("mostRecentEventCount",0));
    var view=(ReactEditText)node.view;
    var update=((ReactTextInputManager)node.manager).getReactTextUpdate(view,new ReactStylesDiffMap(all),state);
    node.manager.updateExtraData(view,update);
  }

  private static void run(Mounted node,JSONArray commands)throws JSONException {
    for(int i=0;i<commands.length();i++){
      JSONArray command=commands.getJSONArray(i);
      if(command.getInt(0)<=node.command)continue;
      node.command=command.getInt(0);
      if(command.getString(1).equals("measure")){asked.add(node.view.getId());continue;}
      node.manager.receiveCommand(node.view,command.getString(1),(JavaOnlyArray)bridge(command.getJSONArray(2)));
      System.err.println("source view ran "+command.getString(1));
    }
  }

  private static void pressable(JSONArray children,Set<Integer> found)throws JSONException {
    for(int i=0;i<children.length();i++){
      JSONArray child=children.getJSONArray(i);
      if(child.getJSONObject(2).optBoolean("isPressable"))found.add(child.getInt(1));
      pressable(child.getJSONArray(3),found);
    }
  }

  // React Android measures and draws a paragraph from the same state.
  private static void text(Mounted node,JSONArray json)throws Exception {
    String content=json.toString();
    if(content.equals(node.text))return;
    if(node.paragraph==null)measured(node);
    node.text=content;
    node.paragraph=new TextState(json);
    node.links.clear();
    pressable(json.getJSONArray(3),node.links);
    node.shadow.dirty();
    var props=new JavaOnlyMap();
    JSONObject all=json.getJSONObject(2);
    for(String key:all.keySet())put(props,key,bridge(all.get(key)));
    node.manager.updateExtraData(node.view,textUpdate.invoke(node.manager,node.view,new ReactStylesDiffMap(props),node.paragraph.state()));
  }

  // Yoga lays a child out inside its parent, except a stack's screens and a screen's header, which Android places.
  private static boolean flows(Mounted parent,Mounted child){
    return !parent.name.equals(STACK) && !child.name.equals(HEADER);
  }

  private static void children(Mounted node,JSONArray json,Set<Integer> seen)throws Exception {
    List<Mounted> wanted=new ArrayList<>();
    List<Integer> order=new ArrayList<>();
    for(int i=0;i<json.length();i++){
      wanted.add(reconcile(json.getJSONArray(i),seen));
      order.add(json.getJSONArray(i).getInt(1));
    }
    var manager=(ViewGroupManager)node.manager;
    for(int i=node.children.size()-1;i>=0;i--)if(!order.contains(node.children.get(i))){
      manager.removeViewAt(node.view,i);
      node.children.remove(i);
    }
    for(int i=0;i<order.size();i++){
      if(i<node.children.size() && node.children.get(i).equals(order.get(i))){
        // A Host that lost a prop has a new view under its old tag.
        if(json.getJSONArray(i).getString(0).equals("HostView") && manager.getChildAt(node.view,i)!=wanted.get(i).view){
          manager.removeViewAt(node.view,i);
          manager.addView(node.view,wanted.get(i).view,i);
        }
        continue;
      }
      int old=node.children.indexOf(order.get(i));
      if(old>=0){manager.removeViewAt(node.view,old);node.children.remove(old);}
      View child=wanted.get(i).view;
      if(child.getParent() instanceof ViewGroup parent)parent.removeView(child);
      manager.addView(node.view,child,i);
      node.children.add(i,order.get(i));
    }
    // A child that leaves Yoga's tree loses its layout, which React Native keeps: rebuild from the first change only.
    List<LayoutShadowNode> flowing=new ArrayList<>();
    for(Mounted child:wanted)if(flows(node,child))flowing.add(child.shadow);
    int same=0;
    while(same<flowing.size() && same<node.shadow.getChildCount() && node.shadow.getChildAt(same)==flowing.get(same))same++;
    while(node.shadow.getChildCount()>same)node.shadow.removeChildAt(node.shadow.getChildCount()-1);
    for(int i=same;i<flowing.size();i++)node.shadow.addChildAt(flowing.get(i),i);
  }

  private static void exact(View view,int w,int h){
    view.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
  }

  private static int padding(Mounted node,int edge){return Math.round(node.shadow.getPadding(edge));}

  // Yoga's boxes on the pixel grid, each edge rounded from its absolute position as React Native rounds them.
  private static void place(Mounted node,float left,float top){
    float x=left+node.shadow.getLayoutX(),y=top+node.shadow.getLayoutY();
    int l=Math.round(x)-Math.round(left),t=Math.round(y)-Math.round(top);
    int w=Math.round(x+node.shadow.getLayoutWidth())-Math.round(x),h=Math.round(y+node.shadow.getLayoutHeight())-Math.round(y);
    if(node.name.equals(INPUT))((com.facebook.react.uimanager.BaseViewManager)node.manager).setPadding(node.view,
        padding(node,com.facebook.react.uimanager.Spacing.START),padding(node,com.facebook.react.uimanager.Spacing.TOP),
        padding(node,com.facebook.react.uimanager.Spacing.END),padding(node,com.facebook.react.uimanager.Spacing.BOTTOM));
    exact(node.view,w,h);
    // The toolbar places a header subview itself, from the size React gave it.
    if(!node.name.equals(SUBVIEW))node.view.layout(l,t,l+w,t+h);
    for(int tag:node.children)place(mounted.get(tag),x,y);
  }

  // Lays out what flows inside a node whose own frame Android decided, and records that frame.
  private static void flow(Mounted node,float w,float h,StringBuilder frames){
    node.shadow.setStyleWidth(w);
    node.shadow.setStyleHeight(h);
    node.shadow.calculateLayout();
    for(int tag:node.children){
      Mounted child=mounted.get(tag);
      if(flows(node,child))place(child,0,0);
    }
    frames.append(node.shadow.getReactTag()).append(':').append(w).append('x').append(h).append(' ');
  }

  /** Lays the tree out from the frames Android reports. True when a frame changed, so Android must lay out again. */
  static boolean arrange(){
    if(root==null)return false;
    float density=DisplayMetricsHolder.getScreenDisplayMetrics().density;
    var frames=new StringBuilder();
    // A Host sized by its content reports it once Compose has measured; its style gives way to it.
    for(Mounted node:mounted.values()){
      List<Double> size=node.manager==null?ComposeTree.contentSize(node.shadow.getReactTag()):null;
      if(size==null)continue;
      if(size.get(0)!=null)node.shadow.setStyleWidth((float)(size.get(0)*density));
      if(size.get(1)!=null)node.shadow.setStyleHeight((float)(size.get(1)*density));
      frames.append(node.shadow.getReactTag()).append('=').append(size).append(' ');
    }
    if(root.name.equals(STACK)){
      exact(root.view,width,height);
      root.view.layout(0,0,width,height);
    }else{
      flow(root,width,height,frames);
      exact(root.view,width,height);
      root.view.layout(0,0,width,height);
    }
    for(Mounted node:mounted.values()){
      if(node.state==null || !(node.name.equals(SCREEN) || node.name.equals(HEADER)))continue;
      if(node.name.equals(HEADER)){
        // As the library's shadow node does: the toolbar's frame, less the insets the toolbar keeps.
        node.shadow.setPadding(com.facebook.yoga.YogaEdge.START.intValue(),(float)node.state.getDouble("paddingStart")*density);
        node.shadow.setPadding(com.facebook.yoga.YogaEdge.END.intValue(),(float)node.state.getDouble("paddingEnd")*density);
        // Its height stays open, as the library leaves it: the toolbar's holds the status bar too.
        flow(node,(float)node.state.getDouble("frameWidth")*density,com.facebook.yoga.YogaConstants.UNDEFINED,frames);
        continue;
      }
      flow(node,(float)node.state.getDouble("frameWidth")*density,(float)node.state.getDouble("frameHeight")*density,frames);
    }
    boolean changed=!frames.toString().equals(sizes);
    sizes=frames.toString();
    if(!changed)layouts();
    return changed;
  }

  // React Native's C++ sends a view that asked for it its frame in its parent, whenever that changes.
  private static void layouts(){
    int before=HostReactContext.events.size();
    for(Mounted node:mounted.values()){
      if(!node.shadow.shouldNotifyOnLayout())continue;
      var view=node.view;
      float density=DisplayMetricsHolder.getScreenDisplayMetrics().density;
      String frame=String.format(Locale.ROOT,"{\"layout\":{\"x\":%s,\"y\":%s,\"width\":%s,\"height\":%s}}",
          view.getLeft()/density,view.getTop()/density,view.getWidth()/density,view.getHeight()/density);
      if(frame.equals(node.layout))continue;
      node.layout=frame;
      HostReactContext.events.add(new String[]{String.valueOf(node.shadow.getReactTag()),"topLayout",frame});
    }
    var frames=new JSONArray();
    for(int tag:asked)if(mounted.containsKey(tag))frames.put(frame(mounted.get(tag).view));
    asked.clear();
    // Ahead of the layout events, as a device answers a measure before it sends them.
    if(frames.length()>0)HostReactContext.events.add(before,new String[]{String.valueOf(root.shadow.getReactTag()),"topMeasures",frames.toString()});
  }

  /** The frames of the views from this one up to the root, as React Native's measure() gives them. */
  static String measures(View view){
    var list=new JSONArray();
    for(View each=view;each!=null && each!=rootView;each=each.getParent() instanceof View parent?parent:null)
      if(mounted.containsKey(each.getId()))list.put(frame(each));
    return list.toString();
  }

  private static JSONArray frame(View view){
    float density=DisplayMetricsHolder.getScreenDisplayMetrics().density;
    int[] page=new int[2],origin=new int[2];
    view.getLocationInWindow(page);
    rootView.getLocationInWindow(origin);
    return new JSONArray(Arrays.asList(view.getId(),view.getLeft()/density,view.getTop()/density,
        view.getWidth()/density,view.getHeight()/density,(page[0]-origin[0])/density,(page[1]-origin[1])/density));
  }

  /** The events views dispatched since the last call, one record each: tag, handler name and JSON payload. */
  static String events(){
    var lines=new ArrayList<String>();
    for(String[] event:HostReactContext.events)
      // A Text inside a Text takes touches without a view of its own.
      if(event[1].startsWith("topTouch") || mounted.containsKey(Integer.parseInt(event[0])))lines.add(event[0]+" on"+event[1].substring(3)+" "+event[2]);
    HostReactContext.events.clear();
    return String.join("\u001e",lines);
  }

  private static JSONObject target(View view,String role,String state,String... texts)throws JSONException {
    int x=0,y=0;
    for(View each=view;each!=null;each=each.getParent() instanceof View parent?parent:null){
      x+=each.getLeft()-each.getScrollX();
      y+=each.getTop()-each.getScrollY();
    }
    // An input scrolls its own text, not itself.
    x+=view.getScrollX();
    y+=view.getScrollY();
    return new JSONObject().put("texts",new JSONArray(List.of(texts))).put("role",role).put("state",state)
        .put("selected",JSONObject.NULL).put("enabled",view.isEnabled())
        .put("bounds",new JSONArray().put(x).put(y).put(x+view.getWidth()).put(y+view.getHeight()));
  }

  // The shown screen's toolbar Back button, or null.
  private static JSONObject back()throws JSONException {
    JSONObject back=null;
    if(root.name.equals(STACK))for(int screen:root.children)for(int tag:mounted.get(screen).children){
      Mounted node=mounted.get(tag);
      if(!node.name.equals(HEADER))continue;
      var toolbar=((com.swmansion.rnscreens.ScreenStackHeaderConfig)node.view).getToolbar();
      if(!toolbar.isAttachedToWindow() || !toolbar.isShown())continue;
      for(int i=0;i<toolbar.getChildCount();i++){
        View button=toolbar.getChildAt(i);
        if(button instanceof android.widget.ImageButton && button.isClickable() && button.getVisibility()==View.VISIBLE)
          back=target(button,"Back","",String.valueOf(button.getContentDescription()));
      }
    }
    return back;
  }

  // Whether TalkBack would reach the view: shown, and under nothing that hides its children from it.
  private static boolean readable(View view){
    if(!view.isAttachedToWindow() || !view.isShown())return false;
    for(View each=view;each!=null;each=each.getParent() instanceof View parent?parent:null)
      if(each.getImportantForAccessibility()==View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS)return false;
    return true;
  }

  // A view's own label, or the text inside it.
  private static String spoken(View view){
    if(view.getContentDescription()!=null)return view.getContentDescription().toString();
    if(view instanceof android.widget.TextView text)return text.getText().toString();
    var words=new ArrayList<String>();
    if(view instanceof ViewGroup group)for(int i=0;i<group.getChildCount();i++){
      String part=spoken(group.getChildAt(i));
      if(!part.isEmpty())words.add(part);
    }
    return String.join(", ",words);
  }

  // A pressable Text inside a Text is only a span: its place is where the first line of it was drawn.
  private static void links(JSONArray list,ReactTextView view,Set<Integer> links)throws JSONException {
    if(links.isEmpty() || view.getLayout()==null || !(view.getText() instanceof Spanned text))return;
    for(var span:text.getSpans(0,text.length(),ReactTagSpan.class)){
      if(!links.contains(span.getReactTag()))continue;
      int start=text.getSpanStart(span),end=text.getSpanEnd(span),line=view.getLayout().getLineForOffset(start);
      var link=target(view,"Link","",text.subSequence(start,end).toString());
      var bounds=link.getJSONArray("bounds");
      int x=bounds.getInt(0)+view.getTotalPaddingLeft(),y=bounds.getInt(1)+view.getTotalPaddingTop();
      int last=Math.min(end,view.getLayout().getLineVisibleEnd(line));
      link.put("bounds",new JSONArray().put(x+Math.round(view.getLayout().getPrimaryHorizontal(start)))
          .put(y+view.getLayout().getLineTop(line)).put(x+Math.round(view.getLayout().getSecondaryHorizontal(last)))
          .put(y+view.getLayout().getLineBottom(line)));
      list.put(link);
    }
  }

  // React Native reads a label and its value as one text; they are listed apart, so a name keeps.
  private static JSONObject press(View view)throws JSONException {
    String state=view.isSelected()?"Selected":"",spoken=spoken(view);
    return view.getTag(com.facebook.react.R.id.accessibility_label) instanceof String label && spoken.startsWith(label)
        ?target(view,"Press",state,label,spoken.substring(label.length()).replaceFirst("^, ","")):target(view,"Press",state,spoken);
  }

  /**
   * What a person can tap in Android's own views, in the record format of the Compose peer's
   * targets: the toolbar's Back button, text inputs and what React made clickable, named as
   * TalkBack reads them. A view with a test id is listed by it too.
   */
  static String targets()throws JSONException {
    var list=new JSONArray();
    if(root==null)return list.toString();
    var back=back();
    if(back!=null)list.put(back);
    for(Mounted node:mounted.values()){
      if(node.manager==null || !readable(node.view))continue;
      if(node.view.getTag() instanceof String id)list.put(target(node.view,"Test","",id,spoken(node.view)));
      if(node.view instanceof ReactTextView text)links(list,text,node.links);
      if(!(node.view instanceof ReactEditText field)){
        if(node.view.isClickable())list.put(press(node.view));
        continue;
      }
      var label=field.getContentDescription()!=null?field.getContentDescription():field.getHint();
      list.put(target(field,"Input",field.isFocused()?"Focused":"",label==null?"":label.toString(),field.getText().toString()));
    }
    return list.toString();
  }

  /** Mounts or updates the tree under the parent. Returns the view the parent holds. */
  static View mount(ViewGroup parent,String tree,int width,int height){
    try{return mounted(parent,tree,width,height);}
    catch(RuntimeException e){throw e;}
    catch(Exception e){throw new IllegalArgumentException(e);}
  }

  private static View mounted(ViewGroup parent,String tree,int w,int h)throws Exception {
    var json=new JSONArray(tree);
    if(json.getString(0).equals("HostView"))return ComposeTree.mount(parent,tree);
    if(themed==null)start(parent);
    Set<Integer> seen=new HashSet<>();
    react.mounting();
    root=reconcile(json,seen);
    width=w;
    height=h;
    for(var entry=mounted.entrySet().iterator();entry.hasNext();){
      var old=entry.next();
      if(seen.contains(old.getKey()))continue;
      if(old.getValue().manager==null)ComposeTree.drop(old.getKey());
      else old.getValue().manager.onDropViewInstance(old.getValue().view);
      entry.remove();
    }
    if(root.view.getParent()!=rootView){
      rootView.removeAllViews();
      rootView.addView(root.view,new ViewGroup.LayoutParams(-1,-1));
    }
    arrange();
    react.mounted();
    System.err.println("source ReactTree mounted "+mounted.size()+" views");
    return rootView;
  }
}
