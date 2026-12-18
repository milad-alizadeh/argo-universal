#import "Server.h"
#import <objc/message.h>
#import <objc/runtime.h>

static const double frame = 1. / 60;

// A display link without a display. UIKit's and SwiftUI's animations run on it at 60 Hz.
@interface PhoneClock : NSObject
@property(nonatomic) id target;
@property(nonatomic) SEL selector;
@property(nonatomic) NSTimer *timer;
@property(nonatomic) CFTimeInterval timestamp;
@property(nonatomic) NSInteger preferredFramesPerSecond;
@property(nonatomic) NSInteger frameInterval;
@property(nonatomic) CAFrameRateRange preferredFrameRateRange;
@property(nonatomic, getter=isPaused) BOOL paused;
@end

@implementation PhoneClock
- (CFTimeInterval)duration { return frame; }
- (CFTimeInterval)maximumRefreshRate { return frame; }
- (CFTimeInterval)targetTimestamp { return self.timestamp + frame; }
// SwiftUI transfers its display link between loops after interaction. It
// requires a display identity even when no hardware display is attached.
- (id)display { return [UIScreen.mainScreen valueForKey:@"displayConfiguration"]; }

// The real class takes more hints than a timer can use. Accept them.
- (NSMethodSignature *)methodSignatureForSelector:(SEL)name {
  return [super methodSignatureForSelector:name]
             ?: [CADisplayLink instanceMethodSignatureForSelector:name];
}
- (void)forwardInvocation:(NSInvocation *)call {}

- (void)tick {
  if (self.paused) return;
  self.timestamp = CACurrentMediaTime();
  ((void (*)(id, SEL, id))objc_msgSend)(self.target, self.selector, self);
}

- (void)addToRunLoop:(NSRunLoop *)loop forMode:(NSRunLoopMode)mode {
  if (!self.timer) {
    __weak PhoneClock *clock = self;
    self.timer = [NSTimer timerWithTimeInterval:frame repeats:YES block:^(NSTimer *timer) {
      if (clock) [clock tick];
      else [timer invalidate];
    }];
  }
  [loop addTimer:self.timer forMode:mode];
}

- (void)removeFromRunLoop:(NSRunLoop *)loop forMode:(NSRunLoopMode)mode {
  // Removing a run loop mode must not release the target. Only invalidate does.
  if (self.timer)
    CFRunLoopRemoveTimer(loop.getCFRunLoop, (__bridge CFRunLoopTimerRef)self.timer,
                         (__bridge CFStringRef)mode);
}

- (void)invalidate {
  [self.timer invalidate];
  self.timer = nil;
  self.target = nil;
}
@end

static PhoneClock *clockFor(id target, SEL selector) {
  PhoneClock *clock = [PhoneClock new];
  clock.target = target;
  clock.selector = selector;
  clock.timestamp = CACurrentMediaTime();
  return clock;
}

void phone_clock(void) {
  Class link = object_getClass(CADisplayLink.class);
  phone_replace(link, "displayLinkWithTarget:selector:",
                ^id(id me, id target, SEL selector) { return clockFor(target, selector); });
  phone_replace(link, "displayLinkWithDisplay:target:selector:",
                ^id(id me, id display, id target, SEL selector) {
                  return clockFor(target, selector);
                });
  phone_replace(UIScreen.class, "displayLinkWithTarget:selector:",
                ^id(id me, id target, SEL selector) { return clockFor(target, selector); });
  phone_replace(UIScreen.class, "maximumFramesPerSecond", ^NSInteger(id me) { return 60; });
}

// Answers as another class would. What is not set here is zero or nil.
@interface StandIn : NSObject
@property(class, readonly) Class original;
@end
@implementation StandIn
+ (Class)original { return Nil; }
- (NSMethodSignature *)methodSignatureForSelector:(SEL)name {
  return [super methodSignatureForSelector:name]
             ?: [self.class.original instanceMethodSignatureForSelector:name];
}
- (void)forwardInvocation:(NSInvocation *)call {
  char empty[256] = {0};
  if (call.methodSignature.methodReturnLength) [call setReturnValue:empty];
}
@end

// The panel. UIKit paces its updates by its refresh rate, and runs without a pause when it has none.
@interface PhonePanel : StandIn
@end
@implementation PhonePanel
+ (Class)original { return objc_getClass("CADisplay"); }
- (unsigned)displayId { return 1; }
- (CFTimeInterval)heartbeatRate { return frame; }
- (NSInteger)minimumFrameDuration { return 1; }
- (CGRect)bounds { return CGRectMake(0, 0, 402 * 3, 874 * 3); }
- (NSString *)name { return @"LCD"; }
- (NSString *)deviceName { return @"primary"; }
@end

// The screen's description.
@interface PhoneDisplay : StandIn
@end
@implementation PhoneDisplay
+ (Class)original { return objc_getClass("FBSDisplayConfiguration"); }
- (CGRect)bounds { return CGRectMake(0, 0, 402, 874); }
- (CGFloat)scale { return 3; }
- (CGFloat)pointScale { return 3; }
@end

// The end of the frame that follows a time, on a fixed 60 Hz grid.
static CFTimeInterval frameAfter(CFTimeInterval time) { return (floor(time / frame) + 1) * frame; }

// UIKit asks this object when its next frame is due. Its own answer comes from the hardware.
static void frames(void) {
  Class source = objc_getClass("CADynamicFrameRateSource");
  phone_replace(source, "initWithDisplay:", ^id(id me, id display) { return me; });
  phone_replace(source, "setPaused:", ^(id me, BOOL paused) {});
  phone_replace(source, "isPaused", ^BOOL(id me) { return NO; });
  phone_replace(source, "setHighFrameRateReasons:count:",
                ^(id me, const unsigned *reasons, NSUInteger count) {});
  phone_replace(source, "setPreferredFrameRateRange:", ^(id me, CAFrameRateRange range) {});
  phone_replace(source, "commitDeadline",
                ^CFTimeInterval(id me) { return frameAfter(CACurrentMediaTime()); });
  phone_replace(source, "commitDeadlineAfterTimestamp:",
                ^CFTimeInterval(id me, CFTimeInterval time) { return frameAfter(time); });
}

void phone_display(void) {
  frames();
  static PhoneDisplay *display;
  static PhonePanel *panel;
  display = [PhoneDisplay new];
  panel = [PhonePanel new];
  phone_replace(UIScreen.class, "displayConfiguration", ^id(id me) { return display; });
  phone_replace(object_getClass(objc_getClass("CADisplay")), "mainDisplay",
                ^id(id me) { return panel; });
}
