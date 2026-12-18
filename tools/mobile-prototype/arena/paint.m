#define ARENA_STACK 1
void draw_stack(void);
#import "../surface.m"
void enqueue_paint(void (^block)(void)) {
  [draw addObject:block];
}
extern NSImage *clipFrame(NSString *,NSView *);
void draw_asset(NSString *path,NSRect r,BOOL video) {
  NSImage *still=[path hasPrefix:@"<svg "]?[[NSImage alloc] initWithData:[path dataUsingEncoding:NSUTF8StringEncoding]]:video?nil:[[NSImage alloc] initWithContentsOfFile:path];
  if(!video&&!still){fprintf(stderr,"Unsupported image\n");exit(1);}
  enqueue_paint(^{
    NSImage *img=video?clipFrame(path,surface):still;
    if(!img||img.size.width==0||img.size.height==0)return;
    CGFloat sx=r.size.width/img.size.width,sy=r.size.height/img.size.height;
    CGFloat scale=video?MAX(sx,sy):MIN(sx,sy);
    NSSize size=NSMakeSize(img.size.width*scale,img.size.height*scale);
    NSRect dst=NSMakeRect(NSMidX(r)-size.width/2,NSMidY(r)-size.height/2,size.width,size.height);
    [NSGraphicsContext saveGraphicsState];
    NSRectClip(r);
    [img drawInRect:dst fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
    [NSGraphicsContext restoreGraphicsState];
  });
}
static BOOL focusPending;
extern BOOL field_pause(void);
static NSRange savedCaret;
bool search_focus(bool focus) {
  if(useAndroidField()){
    if(!editMounted || backgrounded)return false;
    exchangeField(focus ? @"focus" : @"blur");
    if(!focus && refreshEditor)refreshEditor();
    return editFocused==focus;
  }
  if (!address || address.hidden || backgrounded) return false;
  if (!focus) {
    int range[2];
    if(editor_selection(range)!=1) return false;
    savedCaret=NSMakeRange(range[0],range[1]);
    return [window makeFirstResponder:nil] && field_pause();
  }
  if(![window makeFirstResponder:address] || !address.currentEditor || !field_begin())return false;
  NSTextView *editor=(NSTextView*)address.currentEditor;
  if(NSMaxRange(savedCaret)>editor.string.length)return false;
  editor.selectedRange=savedCaret;
  return field_matches(editor.string,editor.selectedRange);
}
static BOOL preserveText;
bool ime_input(int operation,const char *text,int *state){
  if(!useAndroidField() || !editMounted || !editFocused || backgrounded || operation<0 || operation>4)return false;
  NSString *name=@[@"imeState",@"setComposingText",@"commitText",@"finishComposingText",@"keyPress"][operation];
  NSString *old=editValue;
  NSData *reply=exchangeField([NSString stringWithFormat:@"%@ %@",name,token([NSString stringWithUTF8String:text])]);
  if(reply.length!=8)return false;
  state[0]=(int32_t)OSReadBigInt32(reply.bytes,0);
  state[1]=(int32_t)OSReadBigInt32(reply.bytes,4);
  state[2]=(int)editSelection.location;
  state[3]=(int)editSelection.length;
  state[4]=![old isEqual:editValue];
  if(state[4])deliver_edit(editValue);
  else if(operation && refreshEditor)refreshEditor();
  return true;
}
void preserve_search_text(bool stale) { preserveText=stale; }
void search_field(NSRect rect,NSString *hint,NSString *value,NSDictionary *style,NSString *hintColor) {
  if(useAndroidField()){
    hasAddress=YES;
    int w=(int)round(rect.size.width*2),h=(int)round(rect.size.height*2);
    int x=(int)round(rect.origin.x*2),y=(int)round(rect.origin.y*2);
    if(!editMounted){
      NSString *font=style[@"fontFamily"] ?: @"sans-serif";
      fprintf(stderr,"source field style %s %s %s %s\n",font.UTF8String,[style[@"fontSize"] description].UTF8String,[style[@"color"] description].UTF8String,hintColor.UTF8String);
      exchangeField([NSString stringWithFormat:@"mount %@ %@ %d %d %@ %@ %@ %@ %d %d %u",token(hint ?: @""),token(value ?: @""),w,h,style[@"fontSize"],token(font),style[@"color"],hintColor,x,y,pendingTag]);
      if(!editFocused)[NSException raise:@"Android" format:@"EditText failed to focus"];
      editMounted=YES;
      focusPending=YES;
    }
    NSString *old=editValue;
    NSRange selection=editSelection;
    NSString *cmd=[NSString stringWithFormat:@"draw %d %d %d %d",w,h,x,y];
    if(!preserveText)cmd=[cmd stringByAppendingFormat:@" %@",token(value)];
    NSData *png=exchangeField(cmd);
    if(preserveText){
      if(![old isEqual:editValue] || !NSEqualRanges(selection,editSelection))
        [NSException raise:@"Android" format:@"Stale update changed EditText"];
      fprintf(stderr,"source protected Search %lu %lu %lu\n",old.length,selection.location,selection.length);
    }
    __block NSImage *image=[[NSImage alloc] initWithData:png];
    refreshEditor=^{
      NSString *render=[NSString stringWithFormat:@"draw %d %d %d %d",w,h,x,y];
      image=[[NSImage alloc] initWithData:exchangeField(render)];
      if(!image)[NSException raise:@"Android" format:@"Missing IME rerender"];
      [surface setNeedsDisplay:YES];
    };
    if(!image)[NSException raise:@"Android" format:@"Missing editor pixels"];
    enqueue_paint(^{
      [image drawInRect:rect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
    });
    return;
  }
  NSText *guarded=preserveText ? address.currentEditor : nil;
  NSRange range=guarded ? guarded.selectedRange : NSMakeRange(0,0);
  if(preserveText) value=[(guarded.string ?: address.stringValue) copy];
  BOOL first=!address||address.hidden;
  address_field(rect.origin.y,hint.UTF8String,value.UTF8String);
  address.frame=NSMakeRect(rect.origin.x,NSMidY(rect)-12,rect.size.width,24);
  address.alignment=NSTextAlignmentLeft;
  if(first)focusPending=[window makeFirstResponder:address] && address.currentEditor && field_begin();
  if(address.currentEditor && ![address.stringValue isEqual:value])
    address.currentEditor.string=value;
  field_sync(value);
  lastFieldLength=value.length;
  if(guarded){
    if(guarded!=address.currentEditor || ![guarded.string isEqual:value] ||
       !NSEqualRanges(guarded.selectedRange,range) || !field_matches(value,range))
      [NSException raise:@"Input" format:@"Stale render changed native Search"];
    fprintf(stderr,"source protected Search %lu %lu %lu\n",value.length,range.location,range.length);
  }
}
bool take_focus(void){BOOL v=focusPending;focusPending=NO;return v;}

// Keep the two committed display lists alive until the display clock reaches
// the last frame. Transforms are an approximation of slide_from_right.
extern void finish_stack(void);
static NSArray *lastScene,*outgoing;
static int sliding;
static double epoch;
static const double slideDuration=.32;
extern void startTransitionClock(double,double);
extern double transitionPosition(void);
CALayer *arenaLayer(void){return surface.layer;}
id arenaDisplayLink(id target,SEL selector){return newClock(target,selector);}
static ProbeClock *slideLink;
static void layerAt(NSArray *list,CGFloat x){
  [NSGraphicsContext saveGraphicsState];
  NSAffineTransform *transform=[NSAffineTransform transform];
  [transform translateXBy:x yBy:0];
  [transform concat];
  for(void (^op)(void) in list)op();
  [NSGraphicsContext restoreGraphicsState];
}
void draw_stack(void){
  lastScene=draw;
  if(!sliding){
    double start=CACurrentMediaTime();
    layerAt(draw,0);
    if(getenv("PROBE_PHASES"))fprintf(stderr,"timing draw %lu %.0f\n",draw.count,(CACurrentMediaTime()-start)*1e6);
    return;
  }
  double elapsed=CACurrentMediaTime()-epoch;
  double t=MIN(1.,elapsed/slideDuration);
  double p=transitionPosition();
  if(p<0)p=t*t*(3-2*t); // gamma only
  if(t>=1)p=1;
  double position=sliding>0?p:1-p;
  CGFloat width=NSWidth(surface.bounds);
  layerAt(sliding>0?outgoing:draw,-width*position*.28);
  layerAt(sliding>0?draw:outgoing,width*(1-position));
  fprintf(stderr,"source stackFrame %d %.6f %.5f\n",sliding,elapsed,p);
  if(t>=1){
    slideLink.paused=YES;
    sliding=0; outgoing=nil;
    finish_stack();
    wake();
  }
}
@interface SlideClock:NSObject
@end
@implementation SlideClock
-(void)step:(CADisplayLink*)link { [surface display]; }
@end
void begin_slide(int direction){
  if(!lastScene||sliding)abort();
  sliding=direction; outgoing=lastScene;
  epoch=CACurrentMediaTime();
  startTransitionClock(epoch,slideDuration);
  if(!slideLink){
    slideLink=newClock([SlideClock new],@selector(step:));
    [slideLink addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
  slideLink.paused=NO;
}
int moving_stack(void){return sliding;}

// One Android sibling of the live editor. Use the actual SVG from the app.
#import "../android-layout/Opacity.h"
static int androidIcon=-1;
static BOOL sawIcon;
bool mount_search_icon(int slot,NSRect rect,NSString *svg){
  if(!useAndroidField())return false;
  if(!editMounted || ![svg hasPrefix:@"<svg "] || sawIcon)
    [NSException raise:@"Android" format:@"Missing or ambiguous Search icon"];
  sawIcon=YES;
  androidIcon=slot;
  NSData *pixels=exchangeField([NSString stringWithFormat:@"icon %ld %ld %ld %ld %@",
      lround(rect.origin.x*2),lround(rect.origin.y*2),lround(rect.size.width*2),lround(rect.size.height*2),token(svg)]);
  NSImage *image=[[NSImage alloc] initWithData:pixels];
  if(!image)[NSException raise:@"Android" format:@"Missing Android icon pixels"];
  if(!liveIcon)liveIcon=[IconLayer new];
  IconLayer *layer=liveIcon;
  if(!layer.clock)layer.pixels=image;
  enqueue_paint(^{
    [layer.pixels drawInRect:rect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
  });
  return true;
}
void finish_search_icon(void){
  if(!sawIcon && androidIcon>=0){
    [liveIcon stop];
    liveIcon=nil;
    exchangeField(@"removeIcon");
    androidIcon=-1;
  }
  sawIcon=NO;
  // Restore the activity before mounting the next frame's responders.
  if(!hasAddress && editMounted){
    exchangeField(@"unmount");
    editMounted=NO;
    editValue=nil;
  }
}
bool is_android_icon(int slot){return androidIcon>=0 && slot==androidIcon;}
bool dispatch_android_icon(int slot,double x,double y,bool cancel,double *points,int64_t *times,size_t moves){
  if(!is_android_icon(slot) || !editMounted || backgrounded || moves>32)return false;
  NSMutableString *cmd=[NSMutableString stringWithFormat:@"%@ %ld %ld",cancel?@"iconCancel":@"iconUp",lround(x*2),lround(y*2)];
  for(size_t i=0;i<moves;i++){
    long px=lround((x+points[2+i*2])*2),py=lround((y+points[3+i*2])*2);
    if(px<0 || px>=786 || py<0 || py>=1520)return false;
    [cmd appendFormat:@" %ld %ld",px,py];
  }
  NSData *result=exchangeField(cmd);
  if(result.length!=3+13*(moves+2))return false;
  const uint8_t *reply=result.bytes;
  NSMutableString *timing=[NSMutableString stringWithString:@"source Android MotionEvent ns"];
  for(size_t i=0;i<moves+2;i++){
    const uint8_t *event=reply+3+13*i;
    if(event[0]!=(i==0?0:i<=moves?2:cancel?3:1))return false;
    double px=((event[1]<<8)|event[2])/2.,py=((event[3]<<8)|event[4])/2.;
    if(i==0){points[0]=px;points[1]=py;}
    else if(i<=moves){points[2*i]=px-points[0];points[2*i+1]=py-points[1];}
    else if(px!=(moves?points[0]+points[2*moves]:points[0]) ||
            py!=(moves?points[1]+points[2*moves+1]:points[1]))return false;
    uint64_t value;
    memcpy(&value,event+5,sizeof(value));
    times[i]=(int64_t)CFSwapInt64BigToHost(value);
    if(times[i]<0 || (i && times[i]<times[i-1]))return false;
    [timing appendFormat:@" %lld",times[i]];
  }
  fprintf(stderr,"%s\n",timing.UTF8String);
  fprintf(stderr,"source Android ImageButton slot=%d down=%d end=%d clicks=%d\n",slot,reply[0],reply[1],reply[2]);
  return reply[0]==1 && reply[1]==1 && (moves?reply[2]<=1:reply[2]==(cancel?0:1));
}

// Single pointer on the mounted Search icon, one Android dispatch per command.
bool icon_edge(int slot,int phase,double *xy,int64_t *stamp){
  if(!is_android_icon(slot)||!editMounted||backgrounded||phase<1||phase>3)return false;
  NSString *cmd=phase==1?[NSString stringWithFormat:@"holdIcon %ld %ld",lround(xy[0]*2),lround(xy[1]*2)]:
    phase==2?@"releaseIcon":@"abortIcon";
  NSData *data=exchangeField(cmd);
  if(data.length!=16)return false;
  const uint8_t *p=data.bytes;
  if(!p[0]||p[1]!=(phase!=1)||p[2]!=(phase==2)||p[3]!=(phase==1?0:phase==2?1:3))return false;
  xy[0]=OSReadBigInt16(p,4)/2.;
  xy[1]=OSReadBigInt16(p,6)/2.;
  *stamp=OSReadBigInt64(p,8);
  fprintf(stderr,"source iconEdge action=%d clicks=%d ns=%lld\n",p[3],p[2],*stamp);
  return true;
}

void mount_navigation(NSString *tree){
  static NSString *last;
  if([tree isEqual:last])return;
  exchangeField([@"navMount " stringByAppendingString:token(tree)]);
  last=[tree copy];
}
static float navFloat(const uint8_t *data,int offset){
  uint32_t bits=OSReadBigInt32(data,offset);
  float value;
  memcpy(&value,&bits,4);
  return value;
}
bool navigation_contact(int tag,double *xy,int64_t *times,bool cancel){
  if(backgrounded || !useAndroidField() || xy[0]<0 || xy[0]>=393 || xy[1]<0 || xy[1]>=760)return false;
  NSData *data=exchangeField([NSString stringWithFormat:@"navContact %.3f %.3f %d",xy[0]*2,xy[1]*2,cancel]);
  if(data.length!=58)return false;
  for(int i=0;i<2;i++){
    const uint8_t *p=(const uint8_t*)data.bytes+29*i;
    int found=OSReadBigInt32(p,1);
    times[i]=OSReadBigInt64(p,5);
    float x=navFloat(p,13)/2,y=navFloat(p,17)/2;
    fprintf(stderr,"source TouchTargetHelper action=%d target=%d expected=%d page=%g,%g local=%g,%g ns=%lld\n",
            p[0],found,tag,x,y,navFloat(p,21)/2,navFloat(p,25)/2,times[i]);
    if(found!=tag || p[0]!=(i?(cancel?3:1):0) || x!=xy[0] || y!=xy[1])return false;
    xy[0]=x;xy[1]=y;
  }
  return times[1]>=times[0];
}

NSData *label_request(NSString *operation,id payload){
  NSData *wire=[NSJSONSerialization dataWithJSONObject:payload options:NSJSONWritingSortedKeys error:nil];
  if(!wire)[NSException raise:@"Android" format:@"Invalid label request"];
  return exchangeField([NSString stringWithFormat:@"%@ :%@",operation,[wire base64EncodedStringWithOptions:0]]);
}
int android_activate(int tag){
  if(backgrounded || !useAndroidField() || tag<=0)return 0;
  NSData *reply=exchangeField([NSString stringWithFormat:@"navClick %d",tag]);
  return reply.length==4?OSReadBigInt32(reply.bytes,0):0;
}
const char *android_label_nodes(bool controls){
  static NSString *nodes;
  if(!useAndroidField() || !getenv("PROBE_ANDROID_NAVIGATION"))return NULL;
  nodes=[[NSString alloc] initWithData:exchangeField(controls?@"navControls":@"navNodes") encoding:NSUTF8StringEncoding];
  return nodes.UTF8String;
}
bool arena_window_capture(void){
  if(backgrounded || !useAndroidField() || !editTask)return false;
  NSData *png=exchangeField(@"navCapture");
  NSString *path=@".local/android-window.png";
  if([NSProcessInfo.processInfo.environment[@"PROBE_PRIVATE_CAPTURE"] isEqualToString:@"1"])
    path=[NSString stringWithFormat:@".local/android-window-%d.png",NSProcessInfo.processInfo.processIdentifier];
  return png.length>8 && [png writeToFile:path atomically:YES];
}
const char *arena_launch_options(bool locale){
  static NSString *initial;
  initial=[[NSString alloc] initWithData:exchangeField(locale?@"navLaunch 1":@"navLaunch 0") encoding:NSUTF8StringEncoding];
  return initial.UTF8String;
}
