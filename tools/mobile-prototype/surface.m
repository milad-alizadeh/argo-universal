#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
static NSTextField *address;
static NSUInteger lastFieldLength;
static NSString *pendingAddress;
extern BOOL field_matches(NSString *, NSRange);
static NSString *replacement;
static NSRange editRange;
extern NSString *field_placeholder(NSString *);
extern BOOL field_begin(void);
extern void field_end(void), field_sync(NSString *);
extern BOOL field_replace(NSRange, NSString *);
void deliver_edit(NSString *text) { pendingAddress=[text copy]; }
#ifdef ARENA_STACK
#import "android-layout/Editor.h"
#endif
static BOOL hasAddress, hasGlass;
extern int expo_glass(void *, double, double, double, double, int);
static BOOL mounted;
@interface Surface : NSView <NSTextFieldDelegate>
@end
// A phone's screen has no inactive look. AppKit asks these before it greys a control on a Mac window
// that another app covers, so a capture does not depend on which app is in front.
@interface PhoneWindow : NSWindow
@end
@implementation PhoneWindow
- (BOOL)hasKeyAppearance { return YES; }
- (BOOL)hasMainAppearance { return YES; }
- (BOOL)_hasActiveAppearance { return YES; }
- (BOOL)_hasActiveControls { return YES; }
@end
static NSWindow *window;
static Surface *surface;
static NSPoint point;
static int clicked, key;
static NSMutableArray *draw;
// A hidden or sleeping display may stop NSView display-link callbacks.
// Keep measuring actual CA presentation layers when that happens. Never
// count these timer samples as displayed frames.
@interface ProbeClock : NSObject
@property(nonatomic,strong) CADisplayLink *link;
@property(nonatomic,strong) NSTimer *timer;
@property(nonatomic,strong) id target;
@property(nonatomic) SEL selector;
@property(nonatomic) double last;
@property(nonatomic) BOOL fallback;
@property(nonatomic) BOOL paused;
-(void)addToRunLoop:(NSRunLoop *)loop forMode:(NSRunLoopMode)mode;
-(void)invalidate;
@end
@implementation ProbeClock
-(void)fire:(BOOL)timer {
  if(self.paused || !self.target)return;
  double now=CACurrentMediaTime();
  if(timer && !self.fallback && now-self.last<1./30.)return;
  if(timer!=self.fallback) {
    self.fallback=timer;
    fprintf(stderr,"source transition clock %s visible=%d\n",timer?"timer":"display",
      !!(window.occlusionState & NSWindowOcclusionStateVisible));
  }
  self.last=now;
  id target=self.target;
  SEL selector=self.selector;
  IMP fn=[target methodForSelector:selector];
  if([target methodSignatureForSelector:selector].numberOfArguments==2)
    ((void(*)(id,SEL))fn)(target,selector);
  else ((void(*)(id,SEL,id))fn)(target,selector,self);
}
-(void)pulse:(CADisplayLink *)sender { [self fire:NO]; }
-(void)setPaused:(BOOL)value {
  _paused=value;
  self.link.paused=value;
  self.timer.fireDate=value ? NSDate.distantFuture : [NSDate dateWithTimeIntervalSinceNow:1./30.];
  self.last=CACurrentMediaTime();
  if(!value)self.fallback=NO;
}
-(void)addToRunLoop:(NSRunLoop *)loop forMode:(NSRunLoopMode)mode {
  self.link=[window.screen displayLinkWithTarget:self selector:@selector(pulse:)];
  [self.link addToRunLoop:loop forMode:mode];
  __weak ProbeClock *owner=self;
  self.timer=[NSTimer timerWithTimeInterval:1./60. repeats:YES block:^(NSTimer *timer){
    [owner fire:YES];
  }];
  [loop addTimer:self.timer forMode:mode];
  self.paused=NO;
}
-(void)invalidate {
  [self.link invalidate];
  [self.timer invalidate];
  self.target=nil;
}
@end
static ProbeClock *newClock(id target,SEL selector){
  ProbeClock *clock=[ProbeClock new];
  clock.target=target;
  clock.selector=selector;
  return clock;
}
static ProbeClock *linkClock;
static BOOL due;
static int toggled;
extern void expo_toggle(void *, const char *, double, int, int, void (*)(int));
extern void *toggle_handle(void);
static void toggle_changed(int on) {
  toggled = on ? 4 : 3;
  fprintf(stderr, "source ToggleView.onIsOnChange %d\n", on);
}
extern int expo_picker(void*,const char*,const char*,double,int);
int mount_picker(const char *slots,const char *selection,double y,int enabled) {
  return expo_picker((__bridge void *)surface,slots,selection,y,enabled);
}
void mount_toggle(const char *label, double y, int on, int disabled) {
  @autoreleasepool {
    expo_toggle((__bridge void *)surface, label, y, on, disabled,
                toggle_changed);
  }
}
void wake(void);
void request_tick(void) {
  if (!linkClock) {
    linkClock = newClock(surface,@selector(tick:));
    [linkClock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
  linkClock.paused = NO;
}
@implementation Surface
- (void)tick:(CADisplayLink *)sender {
  sender.paused = YES;
  due = YES;
  wake();
}
- (void)controlTextDidChange:(NSNotification *)note {
  NSRange range=replacement ? editRange : NSMakeRange(0,lastFieldLength);
  NSString *text=replacement ?: address.stringValue;
  if(!field_begin() || !field_replace(range,text))
    [NSException raise:@"Input" format:@"Native delegate rejected edit"];
  lastFieldLength=address.stringValue.length;
}
- (BOOL)acceptsFirstResponder {
  return YES;
}
- (void)keyDown:(NSEvent *)e {
  NSString *s = e.charactersIgnoringModifiers;
  if (s.length == 1) {
    int c = [s characterAtIndex:0];
    if ((c >= 48 && c <= 57) || c == 127)
      key = c;
  }
}
- (BOOL)isFlipped {
  return YES;
}
- (void)mouseDown:(NSEvent *)e {
#ifndef ARENA_STACK
  [window makeFirstResponder:self];
#endif
  // Arena touchables do not claim keyboard focus. Removing the editor
  // transfers the responder in the unmount path.
  point = [self convertPoint:e.locationInWindow fromView:nil];
  clicked = 1;
}
- (void)drawRect:(NSRect)rect {
#ifdef ARENA_STACK
  draw_stack();
#else
  for (void (^paint)(void) in draw)
    paint();
#endif
}
@end
// The phone screen's height in points. A Compose window draws under the system bars too.
static double screenHeight(void) {
  return !getenv("ARENA_LAYOUT") && getenv("PROBE_COMPOSE") ? 852 : 760;
}
void start(void) {
  [NSApplication sharedApplication];
  [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
  [NSApp finishLaunching];
  NSRect r = NSMakeRect(0, 0, 393, screenHeight());
  window = [[PhoneWindow alloc]
      initWithContentRect:r
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable
                  backing:NSBackingStoreBuffered
                    defer:NO];
  window.releasedWhenClosed = NO;
  window.title = getenv("ARENA_LAYOUT") ? @"Arena · Local layout probe" : @"Argo   ·   Rust prototype";
  if (getenv("PROBE_SWITCHER"))
    window.animationBehavior = NSWindowAnimationBehaviorNone;
  surface = [[Surface alloc] initWithFrame:r];
  surface.wantsLayer = YES;
#ifdef PHONE_NAVIGATION
  // Keep the new page live. The outgoing snapshot is its sibling, so a
  // late picker mount cannot paint above both sides of the transition.
  NSView *viewport=[[NSView alloc] initWithFrame:r];
  viewport.wantsLayer=YES;
  viewport.clipsToBounds=YES;
  window.contentView=viewport;
  [viewport addSubview:surface];
#else
  window.contentView = surface;
#endif
  [window makeFirstResponder:surface];
  [window center];
  [window makeKeyAndOrderFront:nil];
  [NSApp activateIgnoringOtherApps:YES];
  fprintf(stderr, "surface %ld\n", (long)window.windowNumber);
}
// AppKit permits posting from a worker. Only the main thread reads or draws
// views.
void wake(void) {
  @autoreleasepool {
    [NSApp postEvent:[NSEvent otherEventWithType:NSEventTypeApplicationDefined
                                        location:NSZeroPoint
                                   modifierFlags:0
                                       timestamp:0
                                    windowNumber:0
                                         context:nil
                                         subtype:0
                                           data1:0
                                           data2:0]
             atStart:NO];
  }
}
static BOOL backgrounded;
extern int scene_change(bool visible,bool before);
int change_visibility(bool visible, bool ios) {
  @autoreleasepool {
    if(visible!=backgrounded||window.visible==visible)return -1;
    double begin = CACurrentMediaTime();
    if(ios)scene_change(visible,true);
    double prepared = CACurrentMediaTime();
    if(visible)[window makeKeyAndOrderFront:nil];
    else [window orderOut:nil];
    if(window.visible!=visible)return -1;
    backgrounded=!visible;
#ifdef ARENA_STACK
    extern void icon_visibility(bool);
    if(!ios){
      // A temporary loss of window focus alone never pauses an Activity.
      if(visible)exchangeField(@"navVisibility 1");
      editor_window_focus(visible);
      if(!visible)exchangeField(@"navVisibility 0");
      icon_visibility(visible);
    }
#endif
    double ordered = CACurrentMediaTime();
    int count = ios ? scene_change(visible,false) : 1;
    if (getenv("PROBE_SWITCHER"))
      fprintf(stderr, "timing visibility %d prepare_us %.0f order_us %.0f finish_us %.0f\n",
              visible, (prepared-begin)*1e6, (ordered-prepared)*1e6,
              (CACurrentMediaTime()-ordered)*1e6);
    return count;
  }
}
int poll_input(double *x, double *y) {
  @autoreleasepool {
    NSEvent *e = [NSApp
        nextEventMatchingMask:NSEventMaskAny
                    untilDate:(clicked || key || pendingAddress || toggled)
                                  ? NSDate.distantPast
                                  : [NSDate dateWithTimeIntervalSinceNow:0.5]
                       inMode:NSDefaultRunLoopMode
                      dequeue:YES];
    if (e)
      [NSApp sendEvent:e];
    if (toggled) {
      int code = toggled;
      toggled = 0;
      return code;
    }
    if (!backgrounded && !window.visible)
      return -1;
    if (due) {
      due = NO;
      return 2;
    }
    if (key) {
      int k = key;
      key = 0;
      return k;
    }
    if (clicked) {
      *x = point.x;
      *y = point.y;
      clicked = 0;
      return 1;
    }
    return 0;
  }
}
extern int expo_disclosure(void *,const char *,double,int);
extern void expo_remove_buttons(void);
int mount_disclosure(const char *slots,double y,int action) {
  return expo_disclosure((__bridge void *)surface, slots, y, action);
}
void reset_scene(void) {
  expo_remove_buttons();
  draw = [NSMutableArray array];
  hasAddress = NO;
  hasGlass = NO;
}
extern void expo_address(void *,double,const char *,const char *,void(*)(const char *),void(*)(void));
extern int address_command(int,const char *);
static void swift_edit(const char *value) { deliver_edit([NSString stringWithUTF8String:value]); }
static BOOL swiftMounted;
void address_field(double y, const char *hint, const char *value) {
  @autoreleasepool {
    hasAddress = YES;
    if (getenv("PROBE_EXPO_ADDRESS") && !strcmp(getenv("PROBE_EXPO_ADDRESS"),"1")) {
      expo_address((__bridge void *)surface,y+32,hint,value,swift_edit,wake);
      swiftMounted=YES;
      return;
    }
    if (!address) {
      address = [[NSTextField alloc] initWithFrame:NSZeroRect];
      address.delegate = surface;
      address.font = [NSFont systemFontOfSize:16];
      address.bordered = NO;
      address.drawsBackground = NO;
      address.alignment = NSTextAlignmentRight;
      address.textColor = NSColor.blackColor;
      address.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
      address.automaticTextCompletionEnabled = NO;
      [surface addSubview:address];
    }
    if(!address.currentEditor){
      NSString *initial=[NSString stringWithUTF8String:value];
      field_sync(initial);
      lastFieldLength=initial.length;
    }
    address.hidden = NO;
    address.frame = NSMakeRect(121, y + 15, 236, 25);
    address.placeholderString = field_placeholder([NSString stringWithUTF8String:hint]);
    if (!address.currentEditor)
      address.stringValue = [NSString stringWithUTF8String:value];
  }
}
// The code overlay receives key events on Surface. Address uses the window field editor.
extern BOOL activate_code(BOOL);
int focus_pair_field(int code) {
  @autoreleasepool {
    if(swiftMounted) {
      if(code==2) return activate_code(NO) && [window makeFirstResponder:nil];
      if(!code) return activate_code(NO) && address_command(1,NULL);
      return address_command(0,NULL) && [window makeFirstResponder:surface] && activate_code(YES);
    }
    if (!address || address.hidden) return 0;
    if (code) {
      if (![window makeFirstResponder:surface] || window.firstResponder != surface) return 0;
      field_end();
      field_sync(address.stringValue);
      return activate_code(YES);
    }
    return [window makeFirstResponder:address] && address.currentEditor && activate_code(NO) && field_begin();
  }
}
// Report actual focus and selection, independently of the JS focus event.
extern int swift_selection(int *);
int editor_selection(int *out) {
#ifdef ARENA_STACK
  if(useAndroidField()){
    if(!editMounted || !editFocused)return 0;
    out[0]=(int)editSelection.location;
    out[1]=(int)editSelection.length;
    return 1;
  }
#endif
  if (swiftMounted) return swift_selection(out);
  NSTextView *editor = (NSTextView *)address.currentEditor;
  if(!editor || window.firstResponder != editor || address.hidden) return 0;
  NSRange range = editor.selectedRange;
  if(!field_matches(editor.string, range)) return -1;
  out[0]=(int)range.location;
  out[1]=(int)range.length;
  return 1;
}
int edit_query(int start, int length, const char *text) {
  @autoreleasepool {
    int caret[2];
#ifdef ARENA_STACK
    if(useAndroidField())return androidEdit(start,length,text);
#endif
    if(start<0 || length<0 || swiftMounted || editor_selection(caret)!=1) return 0;
    NSTextView *editor=(NSTextView *)address.currentEditor;
    NSString *value=editor.string;
    editRange=NSMakeRange(start,length);
    if(NSMaxRange(editRange)>value.length) return 0;
    for(NSNumber *number in @[@(start),@(NSMaxRange(editRange))]){
      NSUInteger i=number.unsignedIntegerValue;
      if(i<value.length && [value rangeOfComposedCharacterSequenceAtIndex:i].location!=i) return -1;
    }
    if(!text){
      extern void field_select(NSRange);
      [editor setSelectedRange:editRange];
      if(!NSEqualRanges(editor.selectedRange,editRange)) return 0;
      field_select(editRange);
      return editor_selection(caret);
    }
    replacement=[NSString stringWithUTF8String:text];
    [editor setSelectedRange:editRange];
    [editor insertText:replacement replacementRange:NSMakeRange(NSNotFound,0)];
    replacement=nil;
    return pendingAddress ? 1 : 0;
  }
}
void enter_address(const char *text) {
#ifdef ARENA_STACK
  if(useAndroidField()){
    if(androidEdit(0,(int)editValue.length,text)!=1)[NSException raise:@"Android" format:@"No focused editor"];
    return;
  }
#endif
  @autoreleasepool {
    [window makeFirstResponder:address];
    NSTextView *editor = (NSTextView *)address.currentEditor;
    if(!editor||!field_begin())return;
    [editor insertText:[NSString stringWithUTF8String:text]
        replacementRange:NSMakeRange(0, editor.string.length)];
  }
}
int read_address(char *buffer, int cap) {
  if (!pendingAddress)
    return 0;
  BOOL ok = [pendingAddress getCString:buffer
                             maxLength:cap
                              encoding:NSUTF8StringEncoding];
  pendingAddress = nil;
  return ok ? 1 : -1;
}
static NSColor *rgb(int c) {
  return [NSColor colorWithSRGBRed:((c >> 16) & 255) / 255.
                             green:((c >> 8) & 255) / 255.
                              blue:(c & 255) / 255.
                             alpha:1];
}
void box_draw(double x, double y, double w, double h, double radius,
              int color) {
  [draw addObject:^{
    [rgb(color) setFill];
    [[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(x, y, w, h)
                                     xRadius:radius
                                     yRadius:radius] fill];
  }];
}
void preview_image(void *ptr) {
  NSImage *image = (__bridge NSImage *)ptr;
  [draw addObject:^{
    [NSGraphicsContext currentContext].imageInterpolation = NSImageInterpolationNone;
    [image drawInRect:NSMakeRect(259,129,80,80)];
  }];
}
void label(const char *s, double x, double y, double w, double size, int color,
           int align) {
  NSString *text = [NSString stringWithUTF8String:s];
  [draw addObject:^{
    NSMutableParagraphStyle *p = [NSMutableParagraphStyle new];
    if (align)
      p.alignment = NSTextAlignmentRight;
    [text drawInRect:NSMakeRect(x, y, w, 155)
        withAttributes:@{
          NSFontAttributeName :
              [NSFont systemFontOfSize:size
                                weight:size > 22 ? NSFontWeightBold
                                                 : NSFontWeightRegular],
          NSForegroundColorAttributeName : rgb(color),
          NSParagraphStyleAttributeName : p
        }];
  }];
}
void glass_view(double x, double y, double w, double h, int dark) {
  @autoreleasepool {
    hasGlass = YES;
    if (expo_glass((__bridge void *)surface, x, y, w, h, dark) != 1) {
      fprintf(stderr, "unsupported Expo GlassView mount\n");
      exit(3);
    }
    if (!mounted)
      fprintf(stderr, "source Expo GlassView.swift mounted and checked\n");
    mounted = YES;
  }
}
void present(void) {
  @autoreleasepool {
#ifdef ARENA_STACK
    if(!hasAddress && editMounted){
      exchangeField(@"blur");
      editMounted=NO;
      editValue=nil;
    }
#endif
    if(!hasAddress && swiftMounted) {
      expo_address(NULL,0,"","",swift_edit,wake);
      swiftMounted=NO;
    }
    if (!hasAddress && address && !address.hidden) {
      [window makeFirstResponder:surface];
      field_end();
      address.hidden = YES;
      address.stringValue = @"";
      pendingAddress = nil;
    }
    if (!hasGlass && mounted) {
      expo_glass(NULL, 0, 0, 0, 0, 0);
      mounted = NO;
    }
    [surface display];
  }
}
int capture(const char *file) {
  @autoreleasepool {
    NSView *viewport=window.contentView;
    NSBitmapImageRep *rep =
        [viewport bitmapImageRepForCachingDisplayInRect:viewport.bounds];
    [viewport layoutSubtreeIfNeeded];
    [window displayIfNeeded];
    [CATransaction flush];
    [viewport cacheDisplayInRect:viewport.bounds toBitmapImageRep:rep];
    return [[rep representationUsingType:NSBitmapImageFileTypePNG
                              properties:@{}]
        writeToFile:[NSString stringWithUTF8String:file]
         atomically:YES];
  }
}
// Synthetic proof events stay inside this NSView. Never send system-wide input.
void press_at(double x, double y) {
  @autoreleasepool {
    NSView *toggle = (__bridge NSView *)toggle_handle();
    BOOL inToggle = toggle && NSPointInRect(NSMakePoint(x, y), toggle.frame);
    extern int expo_button_at(double,double);
    BOOL inHeader = NO;
#ifdef PHONE_NAVIGATION
    extern bool header_hit(double,double);
    inHeader = header_hit(x,y);
#endif
    if (inHeader || inToggle || expo_button_at(x,y)) {
      NSPoint location = [surface
          convertPoint:inToggle ? NSMakePoint(NSMidX(toggle.frame) +
                                       toggle.fittingSize.width * 0.5 - 20,
                                   NSMidY(toggle.frame)) : NSMakePoint(x,y)
                toView:nil];
      for (int i = 0; i < 2; i++) {
        NSEvent *event =
            [NSEvent mouseEventWithType:i ? NSEventTypeLeftMouseDown
                                          : NSEventTypeLeftMouseUp
                               location:location
                          modifierFlags:0
                              timestamp:NSProcessInfo.processInfo.systemUptime
                           windowNumber:window.windowNumber
                                context:nil
                            eventNumber:0
                             clickCount:1
                               pressure:i];
        [NSApp postEvent:event atStart:YES];
      }
      return;
    }
    NSPoint at = [surface convertPoint:NSMakePoint(x, y) toView:nil];
    NSEvent *event =
        [NSEvent mouseEventWithType:NSEventTypeLeftMouseDown
                           location:at
                      modifierFlags:0
                          timestamp:NSProcessInfo.processInfo.systemUptime
                       windowNumber:window.windowNumber
                            context:nil
                        eventNumber:1
                         clickCount:1
                           pressure:1];
    [surface mouseDown:event];
  }
}
void digit(int code) {
  @autoreleasepool {
    NSString *s = [NSString stringWithFormat:@"%c", code];
    NSEvent *event =
        [NSEvent keyEventWithType:NSEventTypeKeyDown
                               location:NSZeroPoint
                          modifierFlags:0
                              timestamp:NSProcessInfo.processInfo.systemUptime
                           windowNumber:window.windowNumber
                                context:nil
                             characters:s
            charactersIgnoringModifiers:s
                              isARepeat:NO
                                keyCode:19];
    [surface keyDown:event];
  }
}
// A Compose peer frame, drawn below y at the window's width.
int window_image(const char *path, double y) {
  @autoreleasepool {
    NSImage *image = [[NSImage alloc]
        initWithContentsOfFile:[NSString stringWithUTF8String:path]];
    if (!image)
      return 0;
    [draw addObject:^{
      [image drawInRect:NSMakeRect(0, y, 393, screenHeight())
                fromRect:NSZeroRect
               operation:NSCompositingOperationSourceOver
                fraction:1
          respectFlipped:YES
                   hints:nil];
    }];
    return 1;
  }
}

int compose_pixels(const unsigned char *data, double y) {
  @autoreleasepool {
    NSData *bytes = [NSData dataWithBytes:data length:656 * 104 * 4];
    CGDataProviderRef provider =
        CGDataProviderCreateWithCFData((__bridge CFDataRef)bytes);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef frame = CGImageCreate(
        656, 104, 8, 32, 656 * 4, space,
        kCGBitmapByteOrder32Little | kCGImageAlphaPremultipliedFirst, provider,
        NULL, false, kCGRenderingIntentDefault);
    CGDataProviderRelease(provider);
    CGColorSpaceRelease(space);
    if (!frame)
      return 0;
    NSImage *image = [[NSImage alloc] initWithCGImage:frame
                                                 size:NSMakeSize(328, 52)];
    CGImageRelease(frame);
    [draw addObject:^{
      [image drawInRect:NSMakeRect(32, y, 328, 52)
                fromRect:NSZeroRect
               operation:NSCompositingOperationSourceOver
                fraction:1
          respectFlipped:YES
                   hints:nil];
    }];
    return 1;
  }
}
