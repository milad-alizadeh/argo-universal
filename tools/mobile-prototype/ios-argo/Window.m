#import "../ios-layout/Server.h"

#ifndef FULL_ARGO
static UIWindow *surface;
void bind_surface(UIWindow *window) { surface = window; }
NSArray<UIWindow *> *phone_windows(void) { return @[surface]; }
#endif


// Deliver only inside the probe. The system event queue has no connection
// to this window because there is no SpringBoard or device window server.
#import <objc/message.h>
#import <mach/mach_time.h>
#import <dlfcn.h>

static void assignObject(id owner, const char *name, id value) {
  ((void(*)(id,SEL,id))objc_msgSend)(owner,sel_getUid(name),value);
}
static void assignInt(id owner, const char *name, NSInteger value) {
  ((void(*)(id,SEL,NSInteger))objc_msgSend)(owner,sel_getUid(name),value);
}
static void deliver(UITouch *touch, CGPoint p, UITouchPhase phase) {
  UIApplication *app = UIApplication.sharedApplication;
  UIEvent *event = ((id(*)(id,SEL))objc_msgSend)(app,sel_getUid("_touchesEvent"));
  ((void(*)(id,SEL,CGPoint,BOOL))objc_msgSend)(touch,sel_getUid("_setLocationInWindow:resetPrevious:"),p,phase==UITouchPhaseBegan);
  assignInt(touch,"setPhase:",phase);
  double now = NSProcessInfo.processInfo.systemUptime;
  ((void(*)(id,SEL,double))objc_msgSend)(touch,sel_getUid("setTimestamp:"),now);
  if ([event respondsToSelector:sel_getUid("_setTimestamp:")])
    ((void(*)(id,SEL,double))objc_msgSend)(event,sel_getUid("_setTimestamp:"),now);
  typedef CFTypeRef (*Finger)(CFAllocatorRef,uint64_t,uint32_t,uint32_t,uint32_t,double,double,double,double,double,bool,bool,uint32_t);
  Finger make = dlsym(RTLD_DEFAULT,"IOHIDEventCreateDigitizerFingerEvent");
  BOOL contact = phase != UITouchPhaseEnded;
  CFTypeRef finger = make(NULL,mach_absolute_time(),1,2,phase==UITouchPhaseMoved?4:3,
                          p.x,p.y,0,contact,0,contact,contact,0);
  assignObject(touch,"_setHidEvent:",(__bridge id)finger);
  ((void(*)(id,SEL))objc_msgSend)(event,sel_getUid("_clearTouches"));
  assignObject(event,"_setHIDEvent:",(__bridge id)finger);
  ((void(*)(id,SEL,id,BOOL))objc_msgSend)(event,sel_getUid("_addTouch:forDelayedDelivery:"),touch,NO);
  [app sendEvent:event];
  CFRelease(finger);
}

void phone_drag(CGPoint from, CGPoint to, double seconds, void (^done)(void)) {
  UIView *target = nil;
  for (UIWindow *window in phone_windows().reverseObjectEnumerator) {
    target = [window hitTest:from withEvent:nil];
    if (target) break;
  }
  if (!target) { done(); return; }
  UITouch *touch = [UITouch new];
  assignObject(touch,"setWindow:",target.window);
  assignObject(touch,"setView:",target);
  assignInt(touch,"setTapCount:",1);
  assignInt(touch,"_setIsFirstTouchForView:",YES);
  deliver(touch,from,UITouchPhaseBegan);
  double start = CACurrentMediaTime();
  [NSTimer scheduledTimerWithTimeInterval:1./60 repeats:YES block:^(NSTimer *timer) {
    double fraction = MIN(1,(CACurrentMediaTime()-start)/seconds);
    if (fraction < 1) {
      if (!CGPointEqualToPoint(from,to)) {
        CGPoint current = CGPointMake(from.x+(to.x-from.x)*fraction,from.y+(to.y-from.y)*fraction);
        deliver(touch,current,UITouchPhaseMoved);
      }
      return;
    }
    [timer invalidate];
    deliver(touch,to,UITouchPhaseEnded);
    done();
  }];
}

