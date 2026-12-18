#import <AppKit/AppKit.h>
#include <yoga/Yoga.h>
#include <unordered_map>
#include <array>
#include "RNSScreenState.h"
extern "C" void enqueue_paint(void (^block)(void));
extern "C" void draw_asset(NSString *,NSRect,BOOL);
#include <vector>
#include "accessibility.h"
#include "labels.h"
static std::vector<NSRect> targets;
static std::unordered_map<int,int> targetTags;
extern "C" const char *emit_contact(int,double,double,double,double,bool,int,const double *,size_t,const int64_t *);
extern "C" const char *contact_at(int slot,double x,double y,bool cancel,int phase,const double *offsets,size_t count,const int64_t *times) {
  if (!targetTags.contains(slot) || !NSPointInRect(NSMakePoint(x,y),targets.at(slot)))return nullptr;
  auto r=targets[slot];
  if(count>64 || count%2)return nullptr;
  for(size_t i=0;i<count;i+=2)
    if(!NSPointInRect(NSMakePoint(x+offsets[i],y+offsets[i+1]),NSMakeRect(0,0,393,760)))return nullptr;
  return emit_contact(targetTags.at(slot),x,y,r.origin.x,r.origin.y,cancel,phase,offsets,count,times);
}
extern "C" bool mount_search_icon(int,NSRect,NSString *);
extern "C" void finish_search_icon(void);
extern "C" void search_field(NSRect,NSString *,NSString *,NSDictionary *,NSString *);
extern "C" bool target_bounds(int id,double *out){
  if(id<0 || size_t(id)>=targets.size())return false;
  auto r=targets[id];
  out[0]=NSMidX(r);out[1]=NSMidY(r);out[2]=NSMinY(r);
  return !NSIsEmptyRect(r);
}
extern "C" int target_at(double x,double y){
 for(int i=int(targets.size())-1;i>=0;--i)
  if(NSPointInRect(NSMakePoint(x,y),targets[i]))return i;
 return -1;
}
static std::unordered_map<int,std::array<double,6>> bounds;
extern "C" bool measure_tag(int tag,double *out){
  auto match=bounds.find(tag);
  if(match==bounds.end())return false;
  std::copy(match->second.begin(),match->second.end(),out);
  return true;
}
static NSDictionary *attributes(NSDictionary *s);

static NSColor *color(NSString *str){
  if(!str||[str isEqual:@"transparent"])return NSColor.clearColor;
  unsigned hex; double r,g,b,a;
  if(sscanf(str.UTF8String,"#%x",&hex)==1)
    return [NSColor colorWithSRGBRed:((hex>>16)&255)/255. green:((hex>>8)&255)/255. blue:(hex&255)/255. alpha:1];
  if(sscanf(str.UTF8String,"rgba(%lf, %lf, %lf, %lf)",&r,&g,&b,&a)==4)
    return [NSColor colorWithSRGBRed:r/255 green:g/255 blue:b/255 alpha:a];
  if(sscanf(str.UTF8String,"rgb(%lf, %lf, %lf)",&r,&g,&b)==3)
    return [NSColor colorWithSRGBRed:r/255 green:g/255 blue:b/255 alpha:1];
  fprintf(stderr,"Unsupported color %s\n",str.UTF8String); return nil;
}
static NSDictionary *attributes(NSDictionary *s){
  CGFloat size=[s[@"fontSize"] doubleValue] ?: 14;
  auto p=[NSMutableParagraphStyle new];
  if([s[@"textAlign"] isEqual:@"center"]) p.alignment=NSTextAlignmentCenter;
  auto font=[NSFont systemFontOfSize:size weight:[s[@"fontWeight"] intValue]>=600?NSFontWeightSemibold:NSFontWeightRegular];
  return @{NSFontAttributeName:font,NSForegroundColorAttributeName:color(s[@"color"])?:NSColor.whiteColor,NSParagraphStyleAttributeName:p};
}
static YGSize measure(YGNodeConstRef n,float w,YGMeasureMode mode,float,YGMeasureMode){
  NSDictionary *d=(__bridge NSDictionary*)YGNodeGetContext(n);
  NSDictionary *s=d[@"style"];
  if(labels){
    NSSize dim=androidMeasure(d,mode==YGMeasureModeUndefined?-1:(int)round(w*2));
    return {(float)dim.width,(float)dim.height};
  }
  NSSize size=[d[@"text"] boundingRectWithSize:NSMakeSize(mode==YGMeasureModeUndefined?CGFLOAT_MAX:w,CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:attributes(s)].size;
  return {(float)ceil(size.width),(float)MAX(ceil(size.height),[s[@"lineHeight"] doubleValue])};
}
extern "C" NSInteger mount_stack(NSArray*,NSDictionary*);
static YGNodeRef build(NSDictionary *d, NSInteger top=0){
  auto n=YGNodeNew();
  YGNodeSetContext(n,(__bridge void*)d);
  NSDictionary *s=d[@"style"];
  if(d[@"stack"])top=mount_stack(d[@"stack"],d[@"screenProps"]);
  if(top && [d[@"type"] isEqual:@"RNSScreen"]){
    if([d[@"tag"] integerValue]!=top){YGNodeStyleSetDisplay(n,YGDisplayNone);return n;}
    top=0;
  }
  if([d[@"hidden"] boolValue] || (d[@"active"] && [d[@"active"] intValue]==0)){
    YGNodeStyleSetDisplay(n,YGDisplayNone);
    return n;
  }
  if([s[@"alignSelf"] isEqual:@"stretch"])YGNodeStyleSetAlignSelf(n,YGAlignStretch);
  if([s[@"alignSelf"] isEqual:@"center"])YGNodeStyleSetAlignSelf(n,YGAlignCenter);
  if(s[@"marginTop"])YGNodeStyleSetMargin(n,YGEdgeTop,[s[@"marginTop"] floatValue]);
  if(s[@"marginBottom"])YGNodeStyleSetMargin(n,YGEdgeBottom,[s[@"marginBottom"] floatValue]);
  if(s[@"marginLeft"])YGNodeStyleSetMargin(n,YGEdgeLeft,[s[@"marginLeft"] floatValue]);
  if(s[@"marginRight"])YGNodeStyleSetMargin(n,YGEdgeRight,[s[@"marginRight"] floatValue]);
  if(s[@"marginEnd"])YGNodeStyleSetMargin(n,YGEdgeEnd,[s[@"marginEnd"] floatValue]);
  if(s[@"paddingTop"])YGNodeStyleSetPadding(n,YGEdgeTop,[s[@"paddingTop"] floatValue]);
  if(s[@"paddingVertical"])YGNodeStyleSetPadding(n,YGEdgeVertical,[s[@"paddingVertical"] floatValue]);
  if(s[@"paddingBottom"])YGNodeStyleSetPadding(n,YGEdgeBottom,[s[@"paddingBottom"] floatValue]);
  if(s[@"start"])YGNodeStyleSetPosition(n,YGEdgeStart,[s[@"start"] floatValue]);
  if(s[@"end"])YGNodeStyleSetPosition(n,YGEdgeEnd,[s[@"end"] floatValue]);
  if(s[@"height"])YGNodeStyleSetHeight(n,[s[@"height"] floatValue]);
  if([s[@"width"] isKindOfClass:NSString.class]&&[s[@"width"] hasSuffix:@"%"])YGNodeStyleSetWidthPercent(n,[s[@"width"] floatValue]);
  else if(s[@"width"])YGNodeStyleSetWidth(n,[s[@"width"] floatValue]);
  if(s[@"flex"])YGNodeStyleSetFlex(n,[s[@"flex"] floatValue]);
  if(s[@"gap"])YGNodeStyleSetGap(n,YGGutterAll,[s[@"gap"] floatValue]);
  if(s[@"padding"])YGNodeStyleSetPadding(n,YGEdgeAll,[s[@"padding"] floatValue]);
  if(s[@"paddingHorizontal"])YGNodeStyleSetPadding(n,YGEdgeHorizontal,[s[@"paddingHorizontal"] floatValue]);
  if(s[@"borderWidth"])YGNodeStyleSetBorder(n,YGEdgeAll,[s[@"borderWidth"] floatValue]);
  if([s[@"alignItems"] isEqual:@"center"])YGNodeStyleSetAlignItems(n,YGAlignCenter);
  if([s[@"justifyContent"] isEqual:@"space-between"])YGNodeStyleSetJustifyContent(n,YGJustifySpaceBetween);
  if([s[@"justifyContent"] isEqual:@"center"])YGNodeStyleSetJustifyContent(n,YGJustifyCenter);
  if([s[@"flexDirection"] isEqual:@"row"])YGNodeStyleSetFlexDirection(n,YGFlexDirectionRow);
  if([s[@"position"] isEqual:@"absolute"])YGNodeStyleSetPositionType(n,YGPositionTypeAbsolute);
  NSArray *keys=@[@"left",@"top",@"right",@"bottom"];
  for(int i=0;i<4;i++)if(s[keys[i]])YGNodeStyleSetPosition(n,(YGEdge)i,[s[keys[i]] floatValue]);
  if(d[@"text"])YGNodeSetMeasureFunc(n,measure);
  for(NSDictionary *child in d[@"children"])YGNodeInsertChild(n,build(child,top),YGNodeGetChildCount(n));
  return n;
}
static NSMutableArray *navigation;
extern "C" void mount_navigation(NSString *);
extern "C" int navigation_tag(int slot){
  return targetTags.contains(slot)?targetTags.at(slot):-1;
}
static long slop(id value,NSString *edge){
  return lround(2*([value isKindOfClass:NSNumber.class]?[value doubleValue]:[value[edge] doubleValue]));
}
static void collectDescription(NSDictionary *d,NSMutableArray *words){
  if([d[@"axHidden"] boolValue] || [d[@"hidden"] boolValue])return;
  NSString *label=d[@"axLabel"]?:d[@"text"];
  if(label.length)[words addObject:label];
  else for(NSDictionary *child in d[@"children"])collectDescription(child,words);
}
static void projectTarget(NSDictionary *d,NSRect r){
  id inset=d[@"hitSlop"];
  NSString *events=d[@"pointerEvents"]?:d[@"style"][@"pointerEvents"]?:@"auto";
  NSMutableArray *words=[NSMutableArray new];
  collectDescription(d,words);
  NSString *description=[[[words componentsJoinedByString:@", "] dataUsingEncoding:NSUTF8StringEncoding] base64EncodedStringWithOptions:0];
  BOOL click=[d[@"androidClick"] boolValue] && (!d[@"accessible"] || [d[@"accessible"] boolValue]);
  [navigation addObject:[NSString stringWithFormat:@"%d,%ld,%ld,%ld,%ld,%d,%@,%ld,%ld,%ld,%ld,%d,%@",
    [d[@"tag"] intValue],lround(2*r.origin.x),lround(2*r.origin.y),lround(2*r.size.width),lround(2*r.size.height),
    ![d[@"disabled"] boolValue],events,slop(inset,@"left"),slop(inset,@"top"),slop(inset,@"right"),slop(inset,@"bottom"),click,description]];
}
static int observedTag;
static std::array<double,7> observed;
extern "C" int observed_layout(double *out){
  std::copy(observed.begin(),observed.end(),out);
  return observedTag;
}
static void drawNode(YGNodeRef n,CGFloat left,CGFloat top,bool hidden=false,int escapeTag=0){
  NSDictionary *d=(__bridge NSDictionary*)YGNodeGetContext(n);
  NSDictionary *s=d[@"style"];
  NSRect r=NSMakeRect(left+YGNodeLayoutGetLeft(n),top+YGNodeLayoutGetTop(n),YGNodeLayoutGetWidth(n),YGNodeLayoutGetHeight(n));
  for(NSDictionary *transform in s[@"transform"])r.origin.y+=[transform[@"translateY"] doubleValue];
  if(YGNodeStyleGetDisplay(n)==YGDisplayNone)return;
  hidden=hidden || [d[@"axHidden"] boolValue];
  if(!hidden && [d[@"observeKeyboardLayout"] boolValue]){
    if(observedTag) abort();
    observedTag=[d[@"tag"] intValue];
    auto count=YGNodeGetChildCount(n);
    auto last=count?YGNodeGetChild(n,count-1):nullptr;
    observed={YGNodeLayoutGetLeft(n),YGNodeLayoutGetTop(n),r.size.width,r.size.height,
      YGNodeLayoutGetPadding(n,YGEdgeBottom),
      last?YGNodeLayoutGetTop(last)+r.origin.y:0.,
      last?double(YGNodeLayoutGetHeight(last)):0.};
  }
  if([d[@"axEscape"] boolValue])escapeTag=[d[@"tag"] intValue];
  if(!hidden)mountElement(d,r,escapeTag);
  bounds[[d[@"tag"] intValue]]={YGNodeLayoutGetLeft(n),YGNodeLayoutGetTop(n),r.size.width,r.size.height,r.origin.x,r.origin.y};
  if([d[@"type"] isEqual:@"RNSScreen"])
    fprintf(stderr,"source Yoga RNSScreen %d %.1f %.1f %.1f %.1f\n",[d[@"tag"] intValue],r.origin.x,r.origin.y,r.size.width,r.size.height);
  if([d[@"type"] isEqual:@"Button"] && d[@"action"]){
    int index=d[@"action"]?[d[@"action"] intValue]:0;
    if(index>=0 && index<128){
      if(targets.size()<=size_t(index))targets.resize(index+1);
      targets[index]=r;
      if(navigation && !hidden && !NSIsEmptyRect(r) && [d[@"touchResponder"] boolValue])projectTarget(d,r);
      if([d[@"touchResponder"] boolValue])targetTags[index]=[d[@"tag"] intValue];
      if([d[@"identifier"] isEqual:@"searchBox-crossButton"] &&
         mount_search_icon(index,r,[d[@"children"] firstObject][@"asset"]))return;
      fprintf(stderr,"source Yoga button %d %.1f %.1f %.1f %.1f\n",index,r.origin.x,r.origin.y,r.size.width,r.size.height);
    }
  }
  if([d[@"type"] isEqual:@"Address"]){
    if([d[@"editable"] boolValue])search_field(r,d[@"placeholder"],d[@"value"],s,d[@"hintColor"]);
    else if(labels)mountHint(d,r);
    else enqueue_paint(^{[d[@"placeholder"] drawAtPoint:NSMakePoint(r.origin.x,r.origin.y+11) withAttributes:@{NSFontAttributeName:[NSFont systemFontOfSize:15],NSForegroundColorAttributeName:NSColor.grayColor}];});
  }
  if(labels && (d[@"vector"] || [d[@"asset"] hasSuffix:@".png"]))mountImage(d,r);
  else if(labels && [d[@"asset"] hasPrefix:@"<svg "])[NSException raise:@"Android" format:@"Missing SVG tree"];
  else if(d[@"asset"])draw_asset(d[@"asset"],r,[d[@"asset"] hasSuffix:@".mp4"]);
  // A missing background used to blend a full clear rectangle per wrapper.
  // Keep layout, hit testing, accessibility and the clip stack independent of paint.
  static const bool reference=getenv("PROBE_PAINT_EMPTY")!=nullptr;
  NSColor *fill=color(s[@"backgroundColor"]);
  NSColor *stroke=s[@"borderColor"] ? color(s[@"borderColor"]) : nil;
  bool fills=fill && (reference || fill.alphaComponent>0);
  bool strokes=stroke && (reference || stroke.alphaComponent>0);
  bool desktopText=d[@"text"] && !labels;
  if(labels && (fills || strokes))mountBox(d,r,fill,stroke);
  else if(fills || strokes || desktopText)enqueue_paint(^{
    if(fills || strokes) {
      CGFloat radius=MIN(MIN(r.size.width,r.size.height)/2,[s[@"borderRadius"] doubleValue]);
      NSBezierPath *path=[NSBezierPath bezierPathWithRoundedRect:r xRadius:radius yRadius:radius];
      if(fills){[fill setFill];[path fill];}
      if(strokes){[stroke setStroke];path.lineWidth=[s[@"borderWidth"] doubleValue];[path stroke];}
    }
    if(desktopText)[d[@"text"] drawInRect:r withAttributes:attributes(s)];
  });
  if(labels && d[@"text"])mountLabel(d,r,n);
  if([s[@"overflow"] isEqual:@"hidden"])enqueue_paint(^{
    [NSGraphicsContext saveGraphicsState];
    CGFloat radius=MIN(MIN(r.size.width,r.size.height)/2,[s[@"borderRadius"] doubleValue]);
    [[NSBezierPath bezierPathWithRoundedRect:r xRadius:radius yRadius:radius] addClip];
  });
  for(size_t i=0;i<YGNodeGetChildCount(n);++i)drawNode(YGNodeGetChild(n,i),r.origin.x,r.origin.y,hidden,escapeTag);
  if([s[@"overflow"] isEqual:@"hidden"])enqueue_paint(^{[NSGraphicsContext restoreGraphicsState];});
}
extern "C" double layout_tree(const char *json){
 @autoreleasepool {
  NSData *data=[NSData dataWithBytes:json length:strlen(json)];
  NSDictionary *tree=[NSJSONSerialization JSONObjectWithData:data options:0 error:nullptr];
  if(!tree)return -1;
  navigation=[NSProcessInfo.processInfo.environment[@"PROBE_ANDROID_NAVIGATION"] isEqual:@"1"]?[NSMutableArray new]:nil;
  labels=navigation?[NSMutableArray new]:nil;
  labelImages=labels?[NSMutableDictionary new]:nil;
  observedTag=0;
  bounds.clear();
  targets.clear();
  targetTags.clear();
  elements=[NSMutableArray new];
  semantics=[NSMutableArray new];
  facebook::react::RNSScreenState state({393,760},{0,0});
  auto n=build(tree);
  YGNodeCalculateLayout(n,state.frameSize.width,state.frameSize.height,YGDirectionLTR);
  drawNode(n,state.contentOffset.x,state.contentOffset.y);
  finish_search_icon();
  if(navigation){
    NSString *treeKey=[navigation componentsJoinedByString:@";"];
    mount_navigation(treeKey);
    finishLabels(treeKey);
  }
  YGNodeFreeRecursive(n);
  return targets.size();
 }
}
