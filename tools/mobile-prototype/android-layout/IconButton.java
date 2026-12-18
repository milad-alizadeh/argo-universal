import android.graphics.*;
import android.view.*;
import android.widget.*;
import org.kxml2.io.KXmlParser;
import org.xmlpull.v1.XmlPullParser;
import java.io.StringReader;

/** Adapter for a single round-stroked SVG path with a full-viewport clip. */
final class IconButton {
  private final FrameLayout root;
  private final ImageButton button;
  private int clicks;
  // Up to 32 moves plus the two terminal points, in dispatch order.
  private final java.nio.ByteBuffer trajectory=java.nio.ByteBuffer.allocate(34*13);
  private boolean observe(View view,MotionEvent event){
    int action=event.getActionMasked();
    if(action==MotionEvent.ACTION_DOWN)trajectory.clear();
    trajectory.put((byte)action).putShort((short)Math.round(event.getRawX()))
        .putShort((short)Math.round(event.getRawY())).putLong(event.getEventTimeNanos());
    return false;
  }
  private String source;

  IconButton(FrameLayout parent){
    root=parent;
    button=new ImageButton(root.getContext(),null,0);
    button.setBackground(null);
    button.setPadding(0,0,0,0);
    button.setScaleType(ImageView.ScaleType.FIT_XY);
    button.setFocusable(false);
    button.setOnTouchListener(this::observe);
    button.setOnClickListener(v->clicks++);
  }

  private static Bitmap raster(String xml,int width,int height) throws Exception {
    KXmlParser parser=new KXmlParser();
    parser.setInput(new StringReader(xml));
    Bitmap pixels=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
    Canvas canvas=new Canvas(pixels);
    int paths=0;
    for(int event=parser.next();event!=XmlPullParser.END_DOCUMENT;event=parser.next()){
      if(event!=XmlPullParser.START_TAG)continue;
      switch(parser.getName()){
        case "svg" -> {
          if(!"0 0 20 20".equals(parser.getAttributeValue(null,"viewBox")))throw new IllegalArgumentException("SVG viewport");
          canvas.scale(width/20f,height/20f);
        }
        case "path" -> {
          if(!"round".equals(parser.getAttributeValue(null,"stroke-linecap")) ||
              !"round".equals(parser.getAttributeValue(null,"stroke-linejoin")))throw new IllegalArgumentException("SVG stroke");
          Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
          paint.setStyle(Paint.Style.STROKE);
          paint.setStrokeCap(Paint.Cap.ROUND);
          paint.setStrokeJoin(Paint.Join.ROUND);
          paint.setColor(Color.parseColor(parser.getAttributeValue(null,"stroke")));
          paint.setStrokeWidth(Float.parseFloat(parser.getAttributeValue(null,"stroke-width")));
          canvas.drawPath(android.util.PathParser.createPathFromPathData(parser.getAttributeValue(null,"d")),paint);
          paths++;
        }
        case "rect" -> {
          if(!"20".equals(parser.getAttributeValue(null,"width")) || !"20".equals(parser.getAttributeValue(null,"height")))throw new IllegalArgumentException("SVG clip");
        }
        case "g","clipPath","defs" -> {}
        default -> throw new IllegalArgumentException("Unsupported SVG element");
      }
    }
    if(paths!=1)throw new IllegalArgumentException("SVG path count");
    return pixels;
  }

  void mount(int x,int y,int w,int h,String xml)throws Exception {
    if(w<1 || h<1 || w>256 || h>256)throw new IllegalArgumentException("Button size");
    if(!xml.equals(source)||button.getWidth()!=w||button.getHeight()!=h){
      button.setImageBitmap(raster(xml,w,h));
      source=xml;
    }
    var params=new FrameLayout.LayoutParams(w,h,Gravity.TOP|Gravity.LEFT);
    params.setMargins(x,y,0,0);
    if(button.getParent()==null)root.addView(button,params);
    else button.setLayoutParams(params);
    clicks=0;
  }
  void remove(){root.removeView(button);}
  byte[] consume(boolean down,boolean finished){
    trajectory.flip();
    byte[] result=java.nio.ByteBuffer.allocate(3+trajectory.remaining()).put((byte)(down?1:0))
        .put((byte)(finished?1:0)).put((byte)clicks).put(trajectory).array();
    trajectory.clear();
    clicks=0;
    return result;
  }
  ImageButton view(){return button;}
}
