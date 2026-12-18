// Touches, typing and the list of controls, for the app that App.m runs.
#import "Server.h"
#import <dlfcn.h>
#import <mach/mach_time.h>
#import <objc/message.h>
#import <objc/runtime.h>

typedef const void *HIDEvent;
typedef enum { down, move, up } Step;

static const int hand = 3, range = 1, contact = 2, position = 4;
static const uint32_t displayField = 11 << 16 | 25;

static id topWindow(CGPoint point) {
  for (UIWindow *window in phone_windows().reverseObjectEnumerator)
    if ([window hitTest:point withEvent:nil]) return window;
  return nil;
}

// A finger as the touch screen's driver reports it, in points. UIKit does the rest: it finds the
// window, the view, SwiftUI's control and every gesture.
static HIDEvent finger(CGPoint point, Step step) {
  HIDEvent (*makeHand)(CFAllocatorRef, uint64_t, int, int, int, int, int, double, double, double,
                       double, double, bool, bool, int) =
      dlsym(RTLD_DEFAULT, "IOHIDEventCreateDigitizerEvent");
  HIDEvent (*makeFinger)(CFAllocatorRef, uint64_t, int, int, int, double, double, double, double,
                         double, double, double, double, double, double, bool, bool, int) =
      dlsym(RTLD_DEFAULT, "IOHIDEventCreateDigitizerFingerEventWithQuality");
  void (*setField)(HIDEvent, uint32_t, long) = dlsym(RTLD_DEFAULT, "IOHIDEventSetIntegerValue");
  void (*append)(HIDEvent, HIDEvent, int) = dlsym(RTLD_DEFAULT, "IOHIDEventAppendEvent");
  void (*setSender)(HIDEvent, uint64_t) = dlsym(RTLD_DEFAULT, "IOHIDEventSetSenderID");
  uint64_t now = mach_absolute_time();
  bool on = step != up;
  int mask = step == move ? position : range | contact;
  HIDEvent whole = makeHand(NULL, now, hand, 0, 0, mask, 0, 0, 0, 0, 0, 0, on, on, 0);
  HIDEvent part = makeFinger(NULL, now, 1, 2, mask, point.x, point.y, 0, 0, 0, 5, 5, 1, 1, 1, on,
                             on, 0);
  setField(whole, displayField, 1);
  setField(part, displayField, 1);
  append(whole, part, 0);
  setSender(whole, 0x8000000817319375);
  CFRelease(part);
  return whole;
}

static void deliver(CGPoint point, Step step) {
  void (*address)(HIDEvent, uint32_t, bool, bool, CFStringRef, double, float) =
      dlsym(RTLD_DEFAULT, "BKSHIDEventSetDigitizerInfo");
  UIWindow *window = topWindow(point);
  HIDEvent event = finger(point, step);
  uint32_t context =
      ((uint32_t(*)(id, SEL))objc_msgSend)(window, sel_getUid("_contextId"));
  address(event, context, false, false, NULL, 0, 0);
  phone_hid(event);
  CFRelease(event);
}

// A drag of no distance is a tap, and one with a long time is a hold.
void phone_drag(CGPoint from, CGPoint to, double seconds, void (^done)(void)) {
  deliver(from, down);
  phone_bar_touched(from);
  BOOL moves = !CGPointEqualToPoint(from, to);
  double began = CACurrentMediaTime();
  NSTimer *moving = [NSTimer timerWithTimeInterval:1. / 60 repeats:YES block:^(NSTimer *timer) {
    double part = MIN(1, (CACurrentMediaTime() - began) / seconds);
    CGPoint point = {from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part};
    if (moves) deliver(point, move);
    if (part < 1) return;
    [timer invalidate];
    deliver(point, up);
    done();
  }];
  // Scrolling moves the loop out of its default mode.
  [NSRunLoop.mainRunLoop addTimer:moving forMode:NSRunLoopCommonModes];
}

static UIResponder *focused(UIView *view) {
  if (view.isFirstResponder) return view;
  for (UIView *child in view.subviews) {
    UIResponder *found = focused(child);
    if (found) return found;
  }
  return nil;
}

BOOL phone_type(NSString *text) {
  for (UIWindow *window in phone_windows()) {
    UIResponder *field = focused(window);
    if (![field conformsToProtocol:@protocol(UIKeyInput)]) continue;
    [(id<UIKeyInput>)field insertText:text];
    return YES;
  }
  return NO;
}

static CGRect boxOf(id node) {
  if ([node isKindOfClass:UIView.class]) return [node convertRect:[node bounds] toView:nil];
  CGRect inside = [node respondsToSelector:@selector(accessibilityFrameInContainerSpace)]
                      ? [node accessibilityFrameInContainerSpace]
                      : CGRectZero;
  id owner = [node respondsToSelector:@selector(accessibilityContainer)]
                 ? [node accessibilityContainer]
                 : nil;
  if (CGRectIsEmpty(inside) || ![owner isKindOfClass:UIView.class])
    return [node accessibilityFrame];
  return [owner convertRect:inside toView:nil];
}

static void describe(id node, NSMutableArray *rows, NSMutableSet *seen, NSString *label, NSMutableArray *matches) {
  if (!node || [seen containsObject:[NSValue valueWithNonretainedObject:node]]) return;
  [seen addObject:[NSValue valueWithNonretainedObject:node]];
  UIView *view = [node isKindOfClass:UIView.class] ? node : nil;
  if (view && (view.hidden || view.alpha < 0.01)) return;
  NSString *name = [node respondsToSelector:@selector(accessibilityIdentifier)]
                       ? [node accessibilityIdentifier]
                       : nil;
  if ([node isAccessibilityElement] || name.length) {
    CGRect box = boxOf(node);
    if (label && !CGRectIsEmpty(box) && [label isEqualToString:[node accessibilityLabel]])
      [matches addObject:node];
    [rows addObject:@{
      @"id" : name ?: @"",
      @"label" : [node accessibilityLabel] ?: @"",
      @"value" : [node accessibilityValue] ?: @"",
      @"type" : NSStringFromClass([node class]),
      @"box" : @[ @(box.origin.x), @(box.origin.y), @(box.size.width), @(box.size.height) ],
    }];
  }
  for (NSString *part in @[ @"_accessibilityUserTestingChildren", @"accessibilityElements" ]) {
    SEL selector = NSSelectorFromString(part);
    if (![node respondsToSelector:selector]) continue;
    id children = ((id(*)(id, SEL))objc_msgSend)(node, selector);
    if ([children isKindOfClass:NSArray.class])
      for (id child in children) describe(child, rows, seen, label, matches);
  }
  for (UIView *child in view.subviews) describe(child, rows, seen, label, matches);
}

NSArray *phone_controls(void) {
  NSMutableArray *rows = [NSMutableArray new];
  NSMutableSet *seen = [NSMutableSet new];
  for (UIWindow *window in phone_windows()) describe(window, rows, seen, nil, nil);
  return rows;
}

// iOS publishes its controls when VoiceOver or a test asks. No preference service runs here, so
// this stays in the process's memory.
void phone_accessibility(void) {
  for (NSString *key in @[ @"ApplicationAccessibilityEnabled", @"AccessibilityEnabled",
                           @"AutomationEnabled" ])
    CFPreferencesSetAppValue((__bridge CFStringRef)key, kCFBooleanTrue,
                             CFSTR("com.apple.Accessibility"));
  int (*on)(void) = dlsym(RTLD_DEFAULT, "_AXSApplicationAccessibilityEnabled");
  fprintf(stderr, "ios-layout: accessibility %d\n", on());
  NSString *root = NSProcessInfo.processInfo.environment[@"SIMULATOR_ROOT"];
  for (NSString *name in @[ @"UIKit", @"SwiftUI" ]) {
    NSString *path = [NSString
        stringWithFormat:@"%@/System/Library/AccessibilityBundles/%@.axbundle", root, name];
    NSBundle *bundle = [NSBundle bundleWithPath:path];
    NSError *error = nil;
    if (![bundle loadAndReturnError:&error])
      fprintf(stderr, "ios-layout: %s\n", error.description.UTF8String);
    Class owner = bundle.principalClass;
    SEL begin = sel_getUid("accessibilityInitializeBundle");
    if ([owner respondsToSelector:begin]) ((void (*)(id, SEL))objc_msgSend)(owner, begin);
  }
}


// Resolve again on every action so a stale UI element cannot be pressed.
BOOL phone_activate(NSString *label) {
  if (!label.length) return NO;
  NSMutableArray *matches = [NSMutableArray new];
  NSMutableSet *seen = [NSMutableSet new];
  for (UIWindow *window in phone_windows()) describe(window, nil, seen, label, matches);
  if (matches.count != 1) return NO;
  id node = matches.firstObject;
  if ([node accessibilityTraits] & UIAccessibilityTraitNotEnabled) return NO;
  return [node accessibilityActivate];
}
