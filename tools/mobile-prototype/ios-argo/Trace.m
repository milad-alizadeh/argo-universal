#import <objc/runtime.h>
#import "MotionFrame.m"

// Observe the real screen controller. Keep the app's implementations in
// place for callbacks and never replace a method on a base class.
@interface ScreenTrace : NSObject
@property(nonatomic) NSMutableArray *rows;
@property(nonatomic) NSHashTable<UIViewController *> *screens;
@property(nonatomic) CADisplayLink *clock;
@property(nonatomic) double start;
@property(nonatomic) BOOL appeared;
@property(nonatomic,weak) UITouch *contact;
@property(nonatomic) BOOL released;
@property(nonatomic) BOOL capture;
@property(nonatomic) NSArray<NSData *> *snapshot;
@property(nonatomic,weak) UIViewController *foreground;
@property(nonatomic) BOOL pushing;
@property(nonatomic,weak) UISwitch *trackedSwitch;
@end
static void inspectAnimations(CALayer *layer, NSMutableArray *keys) {
  for (NSString *key in layer.animationKeys) {
    CAAnimation *a = [layer animationForKey:key];
    double elapsed = [layer convertTime:CACurrentMediaTime() fromLayer:nil] - a.beginTime;
    if (isfinite(elapsed) && isfinite(a.duration))
      [keys addObject:@[key, @(elapsed), @(a.duration), NSStringFromClass([a.delegate class]) ?: @"-"]];
  }
  for (CALayer *child in layer.sublayers) inspectAnimations(child,keys);
}

@implementation ScreenTrace
- (void)tick {
  if (self.rows.count >= 2000) return;
  UISwitch *control = self.trackedSwitch;
  if (control) [self.rows addObject:@[@((CACurrentMediaTime()-self.start)*1000),@"switch",@(control.on),@(control.enabled),@(control.tracking)]];
  if (control && self.rows.count < 250) {
    NSMutableArray *keys = [NSMutableArray new];
    inspectAnimations(control.layer,keys);
    [self.rows addObject:@[@((CACurrentMediaTime()-self.start)*1000),@"animations",keys]];
  }
  NSMutableArray *positions = [NSMutableArray new];
  for (UIViewController *vc in self.screens) {
    UIView *view = vc.viewIfLoaded;
    if (!view.window) continue;
    CALayer *layer = view.layer.presentationLayer;
    if (!layer) continue;
    CGRect frame = [layer convertRect:layer.bounds toLayer:view.window.layer.presentationLayer];
    if (isfinite(frame.origin.x))
      [positions addObject:@[@(vc.hash), @(frame.origin.x)]];
  }
  double t = CACurrentMediaTime();
  [self.rows addObject:@[@((t-self.start)*1000), @"tick", positions]];
  if (self.capture && !self.snapshot && self.foreground) {
    for (NSArray *pos in positions) {
      if ([pos[0] unsignedIntegerValue] != self.foreground.hash) continue;
      CGFloat x = [pos[1] doubleValue];
      CGFloat width = self.foreground.view.window.bounds.size.width;
      if (x < width*0.20 || x > width*0.80) continue;
      self.snapshot = motionFrame(self.foreground.view.window.windowScene);
      [self.rows addObject:@[@((t-self.start)*1000), @"snapshot", pos,
                             @((CACurrentMediaTime()-t)*1000), @(self.snapshot.count)]];
      break;
    }
  }
}
@end

static ScreenTrace *trace;
#import "ControlTrace.m"
static void observeInput(void);

static void observeScreen(Class owner, SEL selector) {
  Method method = class_getInstanceMethod(owner,selector);
  if (!method || method == class_getInstanceMethod(class_getSuperclass(owner),selector)) return;
  void (*original)(id,SEL,BOOL) = (void *)method_getImplementation(method);
  method_setImplementation(method,imp_implementationWithBlock(^(UIViewController *vc, BOOL animated) {
    if (trace.capture && animated && selector == (trace.pushing ? @selector(viewWillAppear:) : @selector(viewWillDisappear:)))
      trace.foreground = vc;
    [trace.screens addObject:vc];
    [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000),
                            NSStringFromSelector(selector), @(vc.hash), @(animated)]];
    original(vc,selector,animated);
    if (selector == @selector(viewDidAppear:)) trace.appeared = YES;
  }));
}

// Observe the request before UIKit decides whether to animate it.
// Install only on the app's navigation subclass, even for inherited methods.
static void navigationRequest(UINavigationController *nav, SEL selector, BOOL animated) {
  if (!trace.clock) return;
  trace.pushing = selector == @selector(pushViewController:animated:);
  [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000), @"navigation",
    NSStringFromSelector(selector), @(animated), @(UIView.areAnimationsEnabled),
    @(appearanceOf(nav)), @(nav.viewIfLoaded.window != nil),
    @(nav.viewIfLoaded.window.windowScene.activationState), @(nav.transitionCoordinator != nil)]];
}

static void observeNavigation(void) {
  Class cls = NSClassFromString(@"RNSNavigationController");
  if (!cls) return;
  SEL push = @selector(pushViewController:animated:);
  SEL pop = @selector(popViewControllerAnimated:);
  Method pushMethod = class_getInstanceMethod(cls, push);
  Method popMethod = class_getInstanceMethod(cls, pop);
  void (*forwardPush)(id,SEL,id,BOOL) = (void *)method_getImplementation(pushMethod);
  id (*forwardPop)(id,SEL,BOOL) = (void *)method_getImplementation(popMethod);
  class_replaceMethod(cls,push,imp_implementationWithBlock(^(UINavigationController *nav,UIViewController *vc,BOOL animated){
    navigationRequest(nav,push,animated);
    forwardPush(nav,push,vc,animated);
  }),method_getTypeEncoding(pushMethod));
  class_replaceMethod(cls,pop,imp_implementationWithBlock(^id(UINavigationController *nav,BOOL animated){
    navigationRequest(nav,pop,animated);
    return forwardPop(nav,pop,animated);
  }),method_getTypeEncoding(popMethod));
}

static NSDictionary *traceCommand(BOOL start, BOOL capture) {
  if (!trace) {
    Class owner = NSClassFromString(@"RNSScreen");
    if (!owner) return @{@"error":@"RNSScreen unavailable"};
    trace = [ScreenTrace new];
    observeInput();
    observeNavigation();
    observeSwitchCompletion();
    watchSwitchMethods(UISwitch.class);
    watchSwitchMethods(NSClassFromString(@"UISwitchModernVisualElement"));
    trace.screens = [NSHashTable weakObjectsHashTable];
    for (NSString *name in @[@"viewWillAppear:",@"viewDidAppear:",@"viewWillDisappear:",@"viewDidDisappear:"])
      observeScreen(owner,NSSelectorFromString(name));
  }
  [trace.clock invalidate];
  trace.clock = nil;
  if (!start) {
    for (UIViewController *vc in trace.screens) {
      if (!vc.viewIfLoaded.window) continue;
      for (UIViewController *parent = vc; parent; parent = parent.parentViewController) {
        SEL state = NSSelectorFromString(@"_appearState");
        NSInteger phase = [parent respondsToSelector:state] ?
          ((NSInteger (*)(id,SEL))[parent methodForSelector:state])(parent,state) : -1;
        fprintf(stderr,"appearance %s %ld %d %d\n",NSStringFromClass(parent.class).UTF8String,
          (long)phase, parent.isBeingPresented, parent.isMovingToParentViewController);
      }
    }
    NSMutableArray *paths = [NSMutableArray new];
    for (NSData *data in trace.snapshot) {
      NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:
        [NSString stringWithFormat:@"motion-%lu.caar",(unsigned long)paths.count]];
      if (![data writeToFile:file atomically:YES]) return @{@"rows":trace.rows};
      [paths addObject:file];
    }
    trace.snapshot = nil;
    trace.capture = NO;
    return @{@"rows":trace.rows, @"layers":paths};
  }
  trace.capture = capture;
  trace.foreground = nil;
  trace.rows = [NSMutableArray new];
  trace.appeared = NO;
  trace.contact = nil;
  trace.released = NO;
  trace.trackedSwitch = nil;
  trace.start = CACurrentMediaTime();
  trace.clock = [CADisplayLink displayLinkWithTarget:trace selector:@selector(tick)];
  [trace.clock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  return @{@"ok":@YES};
}

// Diagnostic only. Inspect the actual target chosen by UIKit, without
// redirecting a touch or recording field contents.
static void observeInput(void) {
  Method action = class_getInstanceMethod(UIControl.class,@selector(sendAction:to:forEvent:));
  void (*forward)(id,SEL,SEL,id,UIEvent *) = (void *)method_getImplementation(action);
  method_setImplementation(action,imp_implementationWithBlock(^(UIControl *sender, SEL cmd, id target, UIEvent *event) {
    if (trace.clock && [sender isKindOfClass:UISwitch.class])
      [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000),@"switchAction",
                             NSStringFromSelector(cmd),@( ((UISwitch *)sender).on )]];
    forward(sender,@selector(sendAction:to:forEvent:),cmd,target,event);
  }));
  Method send = class_getInstanceMethod(UIApplication.class,@selector(sendEvent:));
  void (*original)(id, SEL, UIEvent *) = (void *)method_getImplementation(send);
  method_setImplementation(send,imp_implementationWithBlock(^(UIApplication *app, UIEvent *event) {
    original(app,@selector(sendEvent:),event);
    if (event.type != UIEventTypeTouches || !trace.clock) return;
    for (UITouch *touch in event.allTouches) {
      if (touch.phase == UITouchPhaseBegan) trace.contact = touch;
      if (touch.phase == UITouchPhaseEnded && trace.contact == touch) trace.released = YES;
      NSMutableArray *path = [NSMutableArray new];
      for (UIView *view = touch.view; view; view = view.superview) {
        [path addObject:NSStringFromClass(view.class)];
        if ([view isKindOfClass:UISwitch.class]) {
          UISwitch *control = (UISwitch *)view;
          trace.trackedSwitch = control;
          CGPoint point = [touch locationInView:control];
          fprintf(stderr,"switch xy %.1f %.1f enabled %d tracking %d on %d\n",
                  point.x,point.y,control.enabled,control.tracking,control.on);
        }
      }
      for (UIGestureRecognizer *gesture in touch.gestureRecognizers)
        [path addObject:[NSString stringWithFormat:@"%@:%ld",NSStringFromClass(gesture.class),(long)gesture.state]];
      [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000), @"touch", @(touch.phase), path]];
    }
  }));
}
