#define PHONE_NAVIGATION 1
#import "../surface.m"
#import "Compositor.inc"
extern NSInteger mount_stack(NSArray *,NSDictionary *);
extern void startTransitionClock(double,double),finish_stack(void);
extern double transitionPosition(void);
extern void unmount_picker(void),unmount_toggle(void);
CALayer *arenaLayer(void){return surface.layer;}
id arenaDisplayLink(id target,SEL selector){return newClock(target,selector);}
static int direction;
extern bool prefers_fade(void);
static BOOL captured,fade;
static ProbeClock *display;
static double epoch;
static const double duration=.32;
static NSImageView *oldPage;
static NSView *newPage;
static NSImageView *snapshot(void){
  [surface layoutSubtreeIfNeeded];
  [window displayIfNeeded];
  NSBitmapImageRep *pixels=[surface bitmapImageRepForCachingDisplayInRect:surface.bounds];
  [surface cacheDisplayInRect:surface.bounds toBitmapImageRep:pixels];
  NSImage *image=[[NSImage alloc]initWithSize:surface.bounds.size];
  [image addRepresentation:pixels];
  NSImageView *view=[[NSImageView alloc]initWithFrame:surface.bounds];
  view.image=image;
  return view;
}
static void drawTransition(void){
  double elapsed=CACurrentMediaTime()-epoch;
  double p=transitionPosition();
  if(elapsed>=duration)p=1;
  if(fade){
    oldPage.alphaValue=1-p;
    fprintf(stderr,"source fadeFrame %d %.4f %.4f %.5f\n",direction,oldPage.frame.origin.x,newPage.frame.origin.x,oldPage.alphaValue);
  }else{
  CGFloat width=NSWidth(surface.bounds);
  CGFloat x=direction>0?p:1-p;
  [(direction>0?oldPage:newPage) setFrameOrigin:NSMakePoint(-width*x*.28,0)];
  [(direction>0?newPage:oldPage) setFrameOrigin:NSMakePoint(width*(1-x),0)];
  }
  fprintf(stderr,"source stackFrame %d %.6f %.5f\n",direction,elapsed,p);
  if(!captured && getenv("PROBE_MOTION") && p>=.45 && p<.85){
    captured=YES;
    [surface display];
    if(!capture(direction>0?".local/push.png":".local/back.png"))abort();
    fprintf(stderr,"source captured %d %.5f\n",direction,p);
  }
  if(elapsed>=duration){
    display.paused=YES;
    [oldPage removeFromSuperview];
    [surface setFrameOrigin:NSZeroPoint];
    oldPage=nil;newPage=nil;
    direction=0;
    finish_stack();
    [surface display];
    wake();
  }
}
@interface NavigationClock:NSObject
@end
@implementation NavigationClock
-(void)step:(CADisplayLink*)link { if(newPage)drawTransition(); }
@end
void begin_slide(int delta){
  NSCAssert(!direction,@"Overlapping navigation");
  captured=NO;
  fade=prefers_fade();
  direction=delta;
  oldPage=snapshot();
  unmount_picker();
  unmount_toggle();
}
int moving_stack(void){return direction;}
void show_pages(void){
  if(!direction||newPage)return;
  newPage=surface;
  [window.contentView addSubview:oldPage positioned:(!fade&&direction>0)?NSWindowBelow:NSWindowAbove relativeTo:surface];
  epoch=CACurrentMediaTime();
  startTransitionClock(epoch,duration);
  if(!display){
    display=newClock([NavigationClock new],@selector(step:));
    [display addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
  display.paused=NO;
  drawTransition();
}
#import "Header.inc"
void mount_pages(const char *json){
  @autoreleasepool {
    NSData *data=[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *spec=[NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    NSArray *tags=spec[@"tags"];
    NSCAssert(tags.count==1||tags.count==2,@"Expected one Settings stack");
    mount_stack(tags,spec);
    updateHeader(spec);
  }
}

// Read only this host's own controls. Never query another process.
static NSMutableArray *axControls;
static void inspectHost(NSView *item, NSMutableArray *rows) {
  NSString *role=[item respondsToSelector:@selector(accessibilityRole)] ? [item accessibilityRole] : nil;
  if([role isEqual:NSAccessibilityButtonRole] || [role isEqual:NSAccessibilityCheckBoxRole] || [role isEqual:NSAccessibilityPopUpButtonRole]){
    NSString *label=[item respondsToSelector:@selector(accessibilityLabel)] ? [item accessibilityLabel] : nil;
    NSString *title=[item respondsToSelector:@selector(accessibilityTitle)] ? [item accessibilityTitle] : nil;
    id value=[item respondsToSelector:@selector(accessibilityValue)] ? [item accessibilityValue] : nil;
    BOOL enabled=[item respondsToSelector:@selector(isAccessibilityEnabled)] && [item isAccessibilityEnabled];
    BOOL press=enabled && ([role isEqual:NSAccessibilityButtonRole] || [role isEqual:NSAccessibilityCheckBoxRole])
      && [item respondsToSelector:@selector(accessibilityPerformPress)];
    NSRect screen=[item accessibilityFrame];
    NSRect rect=[surface convertRect:[window convertRectFromScreen:screen] fromView:nil];
    [rows addObject:@{@"role":role,@"label":label.length?label:(title?:@""),
      @"nameSource":@"host",
      @"value":value?[value description]:@"",@"enabled":@(enabled),@"press":@(press),
      @"bounds":@[@(rect.origin.x),@(rect.origin.y),@(rect.size.width),@(rect.size.height)]}];
    [axControls addObject:item];
  }
}
const char *accessibility_tree(void) {
  static NSData *encoded;
  @autoreleasepool {
    axControls=[NSMutableArray new];
    NSMutableArray *rows=[NSMutableArray new];
    [surface layoutSubtreeIfNeeded];
    for(NSView *host in surface.subviews)
      if(!host.hidden)inspectHost(host,rows);
    if(!rows.count)return NULL;
    NSMutableData *data=[[NSJSONSerialization dataWithJSONObject:rows options:0 error:nil] mutableCopy];
    [data appendBytes:"" length:1];
    encoded=data;
    return encoded.bytes;
  }
}
int accessibility_press(int index) {
  if(index<0 || (NSUInteger)index>=axControls.count || direction)return -1;
  id item=axControls[index];
  if(![item isAccessibilityEnabled] || ![item accessibilityPerformPress])return -1;
  if (item == backControl) return 0;
  fprintf(stderr,"source SwiftUI accessibilityPerformPress %d\n",index);
  wake();
  return 0;
}
