package com.horcrux.svg;

import android.graphics.*;
import com.facebook.react.bridge.ReactContext;
import java.util.ArrayList;

// Geometry contract used by the installed shape classes. ViewBox maps
// unitless source coordinates to device pixels once at the layer root.
abstract class RenderableView {
  final float mScale=1;
  ArrayList<PathElement> elements;
  RenderableView(ReactContext unused) {}
  abstract Path getPath(Canvas canvas,Paint paint);
  void invalidate() {} // immutable after the layer is constructed
  double relativeOnWidth(SVGLength n){return number(n);}
  double relativeOnHeight(SVGLength n){return number(n);}
  double relativeOnOther(SVGLength n){return number(n);}
  private static double number(SVGLength n){
    if(n==null)return 0;
    if(n.unit!=SVGLength.UnitType.NUMBER)throw new IllegalArgumentException("SVG units");
    return n.value;
  }
}
