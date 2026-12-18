#import "../ios-layout/Server.h"

static BOOL animating(CALayer *layer, CFTimeInterval now) {
  if (layer.hidden || layer.opacity == 0 || layer.speed == 0) return NO;
  for (NSString *key in layer.animationKeys) {
    CAAnimation *a = [layer animationForKey:key];
    if (isfinite(a.duration) && a.repeatCount < 100 && a.duration > 0 && a.speed > 0 &&
        [layer convertTime:now fromLayer:nil] < a.beginTime + a.duration * MAX(1,a.repeatCount)/a.speed)
    {
      static double last;
      if (now-last > 2) {
        fprintf(stderr,"moving %s %s %.2f duration %.2f\n",
                NSStringFromClass(layer.class).UTF8String, key.UTF8String,
                [layer convertTime:now fromLayer:nil]-a.beginTime, a.duration);
        last = now;
      }
      return YES;
    }
  }
  for (CALayer *child in layer.sublayers) if (animating(child, now)) return YES;
  return NO;
}

static void collectEditors(UIView *view, NSMutableArray *fields) {
  if (view.hidden) return;
  if ([view isKindOfClass:UITextField.class] || [view isKindOfClass:UITextView.class])
    [fields addObject:view];
  for (UIView *child in view.subviews) collectEditors(child, fields);
}

// The code input is transparent. Its visible digits are separate RN paragraphs.
static NSInteger appearanceOf(UIViewController *vc);
static void observeAttachment(void);
#import "Presentation.m"
// Our unassociated scene does not receive a SpringBoard connection.
// RCTAppearance enumerates connectedScenes when an app changes its style.
static void attachLocalScene(UIWindowScene *local) {
  UIApplication *app = UIApplication.sharedApplication;
  if (!local || [app.connectedScenes containsObject:local]) return;
  SEL selector = @selector(connectedScenes);
  Method method = class_getInstanceMethod(UIApplication.class,selector);
  NSSet *(*original)(id,SEL) = (void *)method_getImplementation(method);
  method_setImplementation(method,imp_implementationWithBlock(^NSSet *(UIApplication *me){
    NSSet *existing = original(me,selector) ?: [NSSet set];
    return [existing setByAddingObject:local];
  }));
  fprintf(stderr,"host: connected local scene for window discovery\n");
}

static BOOL scrolling(UIView *view) {
  if (view.hidden || view.alpha == 0) return NO;
  if ([view isKindOfClass:UIScrollView.class]) {
    UIScrollView *scroll = (UIScrollView *)view;
    if (scroll.dragging || scroll.decelerating) return YES;
  }
  if ([NSStringFromClass(view.class) containsString:@"ScrollIndicator"] &&
      view.layer.presentationLayer.opacity > 0) return YES;
  for (UIView *child in view.subviews) if (scrolling(child)) return YES;
  return NO;
}

static NSDictionary *phoneStyle(void) {
  for (UIWindow *window in phone_windows()) {
    if (!window.isKeyWindow) continue;
    return @{@"scene":@(window.windowScene.traitCollection.userInterfaceStyle),
             @"scrolling":@(scrolling(window)),
             @"connected":@([UIApplication.sharedApplication.connectedScenes containsObject:window.windowScene]),
             @"window":@(window.traitCollection.userInterfaceStyle),
             @"override":@(window.overrideUserInterfaceStyle)};
  }
  return @{};
}

static NSDictionary *editorCommand(NSDictionary *order) {
  if (order[@"observePresentation"]) tracePresentation = YES;
  if (order[@"snapshotPresentation"]) recordPresentation("snapshot",nil);
  NSMutableArray *fields = [NSMutableArray new], *result = [NSMutableArray new];
  for (UIWindow *window in phone_windows()) collectEditors(window,fields);
  for (UITextField *field in fields) {
    if (field.secureTextEntry) continue;
    CGRect box = [field convertRect:field.bounds toView:nil];
    if (CGRectIsEmpty(box)) continue;
    NSUInteger index = [fields indexOfObjectIdenticalTo:field];
    if (order[@"focusIndex"] && index == [order[@"focusIndex"] unsignedIntegerValue])
      [field becomeFirstResponder];
    [result addObject:@{@"index":@(index), @"type":NSStringFromClass(field.class),
                        @"keyboard":@(field.keyboardType), @"focused":@(field.isFirstResponder),
                        @"matches":@([field.text isEqualToString:order[@"expected"]]), @"length":@(field.text.length), @"bounds":@[@(box.origin.x),@(box.origin.y),@(box.size.width),@(box.size.height)]}];
  }
  NSMutableArray *controllers = [NSMutableArray new];
  BOOL waiting = NO, ready = NO, moving = NO;
  for (UIWindow *window in phone_windows()) {
    if (animating(window.layer, CACurrentMediaTime())) moving = YES;
    for (UIViewController *vc = window.rootViewController; vc; vc = vc.presentedViewController) {
      [controllers addObject:NSStringFromClass(vc.class)];
      if ([vc.title isEqualToString:@"Waiting for approval"]) {
        waiting = YES;
        ready = vc.viewIfLoaded.window && appearanceOf(vc)==2 &&
                !vc.isBeingPresented && !vc.isBeingDismissed && !vc.transitionCoordinator;
      }
    }
  }
  return @{@"editors":result, @"controllers":controllers, @"waiting":@(waiting), @"readyForApproval":@(ready), @"moving":@(moving)};
}

// React Native reads UIApplication, while the scene callbacks drive SwiftUI.
// In a single-scene host without SpringBoard these must share a lifecycle.
static UIApplicationState lifecycleState = UIApplicationStateInactive;
static void presentRoot(UIWindow *window);
static void trackLifecycle(NSNotificationName name) {
  if ([name isEqual:UIApplicationDidBecomeActiveNotification]) {
    fprintf(stderr, "host: state before activation %ld\n",
            (long)UIApplication.sharedApplication.applicationState);
    lifecycleState = UIApplicationStateActive;
    observePresentations();
    observeAttachment();
    for (UIWindow *window in phone_windows()) presentRoot(window);
    [NSNotificationCenter.defaultCenter addObserverForName:UIWindowDidBecomeKeyNotification object:nil queue:nil usingBlock:^(NSNotification *notification) {
      presentRoot(notification.object);
    }];
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      phone_replace(UIApplication.class, "applicationState",
                    ^UIApplicationState(id me) { return lifecycleState; });
    });
  } else if ([name isEqual:UIApplicationWillResignActiveNotification] ||
             [name isEqual:UIApplicationWillEnterForegroundNotification]) {
    lifecycleState = UIApplicationStateInactive;
  } else if ([name isEqual:UIApplicationDidEnterBackgroundNotification]) {
    lifecycleState = UIApplicationStateBackground;
  }
}

// Only the window root receives the missing scene presentation boundary.
// Descendants remain entirely under UIKit and the app's navigation stack.
static void presentRoot(UIWindow *window) {
  UIViewController *root = window.rootViewController;
  if (!window.isKeyWindow || !root.viewIfLoaded.window || window.hidden) return;
  static NSHashTable *seen;
  if (!seen) seen = [NSHashTable weakObjectsHashTable];
  if ([seen containsObject:root]) return;
  [seen addObject:root];
  fprintf(stderr, "host: presenting %s\n", NSStringFromClass(root.class).UTF8String);
  [root beginAppearanceTransition:YES animated:NO];
  [root endAppearanceTransition];
}

// A local CA context does not acknowledge the first scene commit. Finish
// only the outer navigation container's nonanimated attachment when its
// host has already appeared. UIKit forwards the transition to its children.
static NSInteger appearanceOf(UIViewController *vc) {
  SEL state = NSSelectorFromString(@"_appearState");
  return [vc respondsToSelector:state] ?
      ((NSInteger (*)(id,SEL))[vc methodForSelector:state])(vc,state) : -1;
}

static void observeAttachment(void) {
  // Check once at scene activation and again after a presentation ends.
  // The same outer container may be appearing again after route changes.
  static BOOL scheduled;
  if (scheduled) return;
  scheduled = YES;
  CFRunLoopObserverRef observer = CFRunLoopObserverCreateWithHandler(NULL,kCFRunLoopBeforeWaiting,YES,INT_MAX,
    ^(CFRunLoopObserverRef current, CFRunLoopActivity activity) {
      for (UIWindow *window in phone_windows()) {
        if (!window.isKeyWindow) continue;
        UIViewController *root = window.rootViewController;
        for (UIViewController *host in root.childViewControllers) {
          if (appearanceOf(host)!=2 || host.transitionCoordinator) continue;
          for (UIViewController *child in host.childViewControllers) {
            if (![child isKindOfClass:UINavigationController.class] ||
                child.viewIfLoaded.window!=window || child.transitionCoordinator ||
                appearanceOf(child)!=1) continue;
            // viewWillMoveToWindow: starts an implicit __viewWillAppear:
            // during addSubview. There is no public begin/end pair to end.
            // Complete only that pending implicit appearance via UIKit's
            // matching entry point, preserving its normal child forwarding.
            SEL explicitTransition = NSSelectorFromString(@"inExplicitAppearanceTransition");
            SEL didAppear = NSSelectorFromString(@"__viewDidAppear:");
            if (![child respondsToSelector:explicitTransition] ||
                ![child respondsToSelector:didAppear] ||
                ((BOOL (*)(id,SEL))[child methodForSelector:explicitTransition])(child,explicitTransition)) continue;
            CFRunLoopObserverInvalidate(current);
            scheduled = NO;
            ((void (*)(id,SEL,BOOL))[child methodForSelector:didAppear])(child,didAppear,NO);
            fprintf(stderr,"host: attached %s state %ld\n",NSStringFromClass(child.class).UTF8String,(long)appearanceOf(child));
            return;
          }
        }
      }
    });
  CFRunLoopAddObserver(CFRunLoopGetMain(),observer,kCFRunLoopCommonModes);
  CFRelease(observer);
}
