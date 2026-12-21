import android.graphics.*;
import android.text.*;
import com.android.layoutlib.bridge.Bridge;
import com.android.ide.common.rendering.api.ILayoutLog;
import java.io.*;

import java.util.*;

import com.android.ide.common.rendering.api.*;
import com.android.resources.*;
import com.android.layoutlib.bridge.impl.RenderAction;

import android.view.MotionEvent;
import com.android.internal.lang.System_Delegate;
import android.view.InputDevice;
import android.view.accessibility.AccessibilityNodeInfo;
import android.os.Bundle;
import com.android.ide.common.resources.*;
import com.android.ide.common.resources.configuration.FolderConfiguration;
import com.android.resources.aar.FrameworkResourceRepository;

abstract class LayoutHost extends RenderAction<RenderParams> {
  LayoutHost(RenderParams params){super(params);}
  static RenderParams params(ILayoutLog log,String data,String name){
    var repo=FrameworkResourceRepository.create(java.nio.file.Path.of(data,"framework_res.jar"),Set.of("en"),null,false);
    // The phone the window is: without these, the alternatives for large screens win.
    var device=FolderConfiguration.createDefault();
    device.setSmallestScreenWidthQualifier(new com.android.ide.common.resources.configuration.SmallestScreenWidthQualifier(WIDTH/2));
    device.setScreenWidthQualifier(new com.android.ide.common.resources.configuration.ScreenWidthQualifier(WIDTH/2));
    device.setScreenHeightQualifier(new com.android.ide.common.resources.configuration.ScreenHeightQualifier(HEIGHT/2));
    device.setScreenOrientationQualifier(new com.android.ide.common.resources.configuration.ScreenOrientationQualifier(ScreenOrientation.PORTRAIT));
    device.setScreenSizeQualifier(new com.android.ide.common.resources.configuration.ScreenSizeQualifier(ScreenSize.NORMAL));
    device.setDensityQualifier(new com.android.ide.common.resources.configuration.DensityQualifier(Density.XHIGH));
    var resources=ResourceRepositoryUtil.getConfiguredResources(repo,device);
    var all=new HashMap<>(resources.rowMap());
    var library=LibraryResources.load(device);
    all.put(ResourceNamespace.RES_AUTO,library);
    // The app's own theme when its resources are loaded; the platform's light theme otherwise.
    var styles=library.get(ResourceType.STYLE);
    var theme=styles!=null && styles.containsKey("AppTheme")
        ?ResourceReference.style(ResourceNamespace.RES_AUTO,"AppTheme")
        :ResourceReference.style(ResourceNamespace.ANDROID,"Theme.Material.Light");
    System.err.println("source Theme "+theme.getName());
    var resolver=ResourceResolver.create(all,theme);
    HardwareConfig hw=new HardwareConfig(WIDTH,HEIGHT,Density.XHIGH,320,320,ScreenSize.NORMAL,ScreenOrientation.PORTRAIT,ScreenRound.NOTROUND,false);
    RenderParams params=new RenderParams(name,hw,resolver,new LayoutlibCallback(){
      public Object loadView(String name,Class[] types,Object[] values){throw new UnsupportedOperationException(name);}
      public ResourceReference resolveResourceId(int id){
        var library=LibraryResources.reference(id);
        return library!=null?library:Bridge.resolveResourceId(id);
      }
      public int getOrGenerateResourceId(ResourceReference id){return LibraryResources.id(id);}
      public ILayoutPullParser getParser(ResourceValue v){return null;}
      public AdapterBinding getAdapterBinding(Object key,Map<String,String> data){return null;}
      public ActionBarCallback getActionBarCallback(){return null;}
      public org.xmlpull.v1.XmlPullParser createXmlParser(){return new org.kxml2.io.KXmlParser();}
      public org.xmlpull.v1.XmlPullParser createXmlParserForFile(String name){try {
        String prefix="jar://"+data+"/framework_res.jar!/";
        var parser=createXmlParser();
        parser.setFeature(org.xmlpull.v1.XmlPullParser.FEATURE_PROCESS_NAMESPACES,true);
        if(LibraryResources.owns(name)){
          parser.setInput(new ByteArrayInputStream(java.nio.file.Files.readAllBytes(java.nio.file.Path.of(name))),"UTF-8");
          return parser;
        }
        if(!name.startsWith(prefix))throw new IllegalArgumentException(name);
        try(var jar=new java.util.zip.ZipFile(data+"/framework_res.jar");
            var input=jar.getInputStream(jar.getEntry(name.substring(prefix.length())))){
          parser.setInput(new ByteArrayInputStream(input.readAllBytes()),"UTF-8");
        }
        return parser;
      }catch(Exception e){throw new IllegalStateException(e);}}
      public org.xmlpull.v1.XmlPullParser createXmlParserForPsiFile(String name){return null;}
    },33,36,log){};
    params.setAssetRepository(new AssetRepository(){
      final String prefix="jar://"+data+"/framework_res.jar!/";
      public boolean isSupported(){return true;}
      public boolean isFileResource(String path){return path.startsWith(prefix) || LibraryResources.owns(path);}
      public InputStream openNonAsset(int cookie,String path,int mode) throws IOException {
        if(LibraryResources.owns(path))return new ByteArrayInputStream(java.nio.file.Files.readAllBytes(java.nio.file.Path.of(path)));
        if(!isFileResource(path))throw new FileNotFoundException(path);
        try(var jar=new java.util.zip.ZipFile(data+"/framework_res.jar")){
          var entry=jar.getEntry(path.substring(prefix.length()));
          if(entry==null)throw new FileNotFoundException(path);
          try(var bytes=jar.getInputStream(entry)){return new ByteArrayInputStream(bytes.readAllBytes());}
        }
      }
    });
    return params;
  }
  static final int WIDTH=786, HEIGHT=Integer.getInteger("probe.height",1520);
  // A phone's status bar and gesture bar, when the window runs to the screen's edges as Argo's does.
  static final int STATUS_BAR=HEIGHT>1520?48:0, NAVIGATION_BAR=STATUS_BAR;
  // Bridge needs the platform XML enum table to resolve match_parent,
  // orientation and gravity while inflating the system window resource.
  static Map<String,Map<String,Integer>> enums(File sdk) throws Exception {
    var table=new HashMap<String,Map<String,Integer>>();
    var factory=javax.xml.parsers.SAXParserFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);
    factory.newSAXParser().parse(new File(sdk,"data/res/values/attrs.xml"),new org.xml.sax.helpers.DefaultHandler(){
      String key;
      public void startElement(String uri,String local,String name,org.xml.sax.Attributes attrs){
        if(name.equals("attr"))key=attrs.getValue("name");
        if(key!=null && (name.equals("flag") || name.equals("enum"))){
          int value=Long.decode(attrs.getValue("value")).intValue();
          table.computeIfAbsent(key,k->new HashMap<>()).put(attrs.getValue("name"),value);
        }
      }
      public void endElement(String uri,String local,String name){
        if(name.equals("attr"))key=null;
      }
    });
    return table;
  }

  static RenderParams boot(String[] args,String name) throws Exception {
    String data=args[0];
    Properties props=new Properties();
    try(var in=new FileInputStream(args[1])) {props.load(in);}
    Map<String,String> config=new HashMap<>();
    props.forEach((k,v)->config.put(k.toString(),v.toString()));
    config.put("ro.product.cpu.abilist","arm64-v8a");
    config.put("ro.product.cpu.abilist64","arm64-v8a");
    ILayoutLog log=(ILayoutLog)java.lang.reflect.Proxy.newProxyInstance(LayoutHost.class.getClassLoader(),new Class[]{ILayoutLog.class},
      (proxy,method,values)->{
        System.err.println(method.getName()+" "+Arrays.toString(values));
        if(values!=null) for(Object v:values) if(v instanceof Throwable t)t.printStackTrace();
        return null;
      });
    Bridge bridge=new Bridge();
    if(!bridge.init(config,new File(data,"fonts"),data+"/mac-arm/lib64",
        new File(data,"icu").listFiles(f->f.getName().endsWith(".dat"))[0].getPath(),
        data+"/hyphen-data",new String[]{data+"/keyboards/Generic.kcm"},enums(new File(args[1]).getParentFile()),log))
      throw new IllegalStateException("Layoutlib failed");
    return params(log,data,name);
  }
}
