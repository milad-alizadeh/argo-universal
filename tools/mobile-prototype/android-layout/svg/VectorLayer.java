package com.horcrux.svg;

import android.content.Context;
import android.graphics.*;
import android.view.View;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.PointerEvents;
import com.facebook.react.uimanager.ReactPointerEventsView;
import org.json.*;
import java.util.*;

// Only the numeric SVG subset in the guest app. No external references.
public final class VectorLayer extends View implements ReactPointerEventsView {
  private final RectF viewport;
  private final Map<String,Path> clips=new HashMap<>();
  private final List<Layer> layers=new ArrayList<>();
  private record Layer(Path path,Paint paint,Path clip){}
  private record Length(double value) implements Dynamic {
    public ReadableType getType(){return ReadableType.Number;}
    public double asDouble(){return value;}
    public String asString(){throw new UnsupportedOperationException();}
    public ReadableArray asArray(){throw new UnsupportedOperationException();}
  }
  public PointerEvents getPointerEvents(){return PointerEvents.NONE;}

  public VectorLayer(Context context,JSONObject spec) throws JSONException {
    super(context);
    setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    String[] v=spec.getString("viewBox").trim().split("[ ,]+");
    if(v.length!=4)throw new IllegalArgumentException("Invalid viewBox");
    float x=Float.parseFloat(v[0]),y=Float.parseFloat(v[1]);
    viewport=new RectF(x,y,x+Float.parseFloat(v[2]),y+Float.parseFloat(v[3]));
    if(viewport.isEmpty())throw new IllegalArgumentException("Empty viewBox");
    JSONArray children=spec.getJSONArray("children");
    for(int i=0;i<children.length();i++){
      JSONObject child=children.getJSONObject(i);
      if(child.getString("type").equals("defs"))definitions(child.getJSONArray("children"));
    }
    append(children,spec.optString("fill","black"),null);
    if(layers.isEmpty())throw new IllegalArgumentException("Empty SVG");
  }

  private void definitions(JSONArray defs) throws JSONException {
    for(int i=0;i<defs.length();i++){
      JSONObject def=defs.getJSONObject(i);
      JSONArray children=def.getJSONArray("children");
      if(!def.getString("type").equals("clipPath") || children.length()!=1)
        throw new IllegalArgumentException("Unsupported SVG definition");
      clips.put("url(#"+def.getString("id")+")",geometry(children.getJSONObject(0)));
    }
  }

  private Path geometry(JSONObject node) throws JSONException {
    RenderableView view;
    switch(node.getString("type")){
      case "path" -> {
        PathView path=new PathView(null);
        path.setD(node.getString("d"));
        view=path;
      }
      case "circle" -> {
        CircleView circle=new CircleView(null);
        circle.setCx(new Length(node.getDouble("cx")));
        circle.setCy(new Length(node.getDouble("cy")));
        circle.setR(new Length(node.getDouble("r")));
        view=circle;
      }
      case "rect" -> {
        RectView rect=new RectView(null);
        rect.setX(new Length(node.optDouble("x",0)));
        rect.setY(new Length(node.optDouble("y",0)));
        rect.setWidth(new Length(node.getDouble("width")));
        rect.setHeight(new Length(node.getDouble("height")));
        view=rect;
      }
      default -> throw new IllegalArgumentException("Unsupported SVG geometry");
    }
    Path shape=view.getPath(null,null);
    if(node.has("transform")){
      String op=node.getString("transform");
      if(!op.startsWith("translate(")||!op.endsWith(")"))throw new IllegalArgumentException(op);
      shape.offset(Float.parseFloat(op.substring(10,op.length()-1)),0);
    }
    System.err.println("source RNSVG "+view.getClass().getSimpleName());
    return shape;
  }

  private void append(JSONArray list,String inherited,Path clip) throws JSONException {
    for(int i=0;i<list.length();i++){
      JSONObject node=list.getJSONObject(i);
      String fill=node.optString("fill",inherited);
      String type=node.getString("type");
      if(type.equals("defs"))continue;
      if(type.equals("g")){
        Path mask=Objects.requireNonNull(clips.get(node.getString("clipPath")));
        append(node.getJSONArray("children"),fill,mask);
        continue;
      }
      Path path=geometry(node);
      if(!fill.equals("none")){
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.parseColor(fill));
        layers.add(new Layer(path,paint,clip));
      }
      if(node.has("stroke")){
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(Color.parseColor(node.getString("stroke")));
        paint.setStrokeWidth((float)node.optDouble("strokeWidth",1));
        paint.setStrokeCap(Paint.Cap.valueOf(node.optString("strokeLinecap","butt").toUpperCase(Locale.ROOT)));
        paint.setStrokeJoin(Paint.Join.valueOf(node.optString("strokeLinejoin","miter").toUpperCase(Locale.ROOT)));
        layers.add(new Layer(path,paint,clip));
      }
    }
  }

  @Override protected void onDraw(Canvas canvas){
    int depth=canvas.save();
    canvas.concat(ViewBox.getTransform(viewport,new RectF(0,0,getWidth(),getHeight()),"xMidYMid",0));
    for(Layer layer:layers){
      int level=canvas.save();
      if(layer.clip()!=null)canvas.clipPath(layer.clip());
      canvas.drawPath(layer.path(),layer.paint());
      canvas.restoreToCount(level);
    }
    canvas.restoreToCount(depth);
  }
}
