#import <objc/runtime.h>

// Record only class names and lifecycle states. Never retain the presenter
// or collect the text of an alert, which can contain pairing information.
static __weak UIViewController *origin;
static __weak UIViewController *presentation;
static void recordPresentation(const char *event, UIViewController *caller) {
  UIViewController *vc = presentation;
  if (!vc) return;
  UIViewController *source = origin;
  fprintf(stderr, "presentation %.6f %s caller=%s source=%s attached=%d parent=%s presenter=%s alert=%ld dismissing=%d coordinator=%d\n",
      CACurrentMediaTime(),event,object_getClassName(caller),object_getClassName(source),
      source.viewIfLoaded.window != nil,object_getClassName(source.parentViewController),
      object_getClassName(vc.presentingViewController),(long)appearanceOf(vc),
      vc.isBeingDismissed,vc.transitionCoordinator != nil);
}
// The root presents on behalf of a nested SwiftUI host. In the local
// scene, the root can outlive the host without dismissing its alert.
// A transient window detach or navigation push must not end the alert.
@interface PhoneAlertLifetime : NSObject
@property(nonatomic,weak) UIAlertController *alert;
@end
@implementation PhoneAlertLifetime
- (void)dealloc {
  __weak UIAlertController *pending = _alert;
  dispatch_async(dispatch_get_main_queue(), ^{
    UIAlertController *vc = pending;
    UIViewController *root = vc.presentingViewController;
    if (!vc || !root || root.presentedViewController != vc ||
        vc.presentedViewController || vc.isBeingDismissed ||
        vc.isBeingPresented || vc.transitionCoordinator ||
        !vc.viewIfLoaded.window || appearanceOf(vc) != 2) return;
    fprintf(stderr,"host: alert source released, requesting UIKit dismissal\n");
    [vc dismissViewControllerAnimated:YES completion:^{
      observeAttachment();
      fprintf(stderr,"host: dismissal completed attached=%d presented=%d\n",
              vc.viewIfLoaded.window != nil,vc.presentingViewController != nil);
    }];
  });
}
@end
static BOOL tracePresentation;
static void observePresentations(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    SEL show = @selector(presentViewController:animated:completion:);
    SEL hide = @selector(dismissViewControllerAnimated:completion:);
    Method presentMethod = class_getInstanceMethod(UIViewController.class,show);
    Method dismissMethod = class_getInstanceMethod(UIViewController.class,hide);
    void (*present)(id,SEL,id,BOOL,id) = (void *)method_getImplementation(presentMethod);
    void (*dismiss)(id,SEL,BOOL,id) = (void *)method_getImplementation(dismissMethod);
    method_setImplementation(presentMethod,imp_implementationWithBlock(
      ^(UIViewController *me, UIViewController *vc, BOOL animated, id completion) {
        if ([vc isKindOfClass:UIAlertController.class]) {
          origin = me;
          presentation = vc;
          if (tracePresentation) recordPresentation("present",me);
          if (me.parentViewController && me.viewIfLoaded.window &&
              [NSStringFromClass(vc.class) isEqual:@"SwiftUI.PlatformAlertController"]) {
            PhoneAlertLifetime *life = [PhoneAlertLifetime new];
            life.alert = (UIAlertController *)vc;
            objc_setAssociatedObject(me, (__bridge const void *)life, life, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
          }
        }
        present(me,show,vc,animated,completion);
      }));
    method_setImplementation(dismissMethod,imp_implementationWithBlock(
      ^(UIViewController *me, BOOL animated, id completion) {
        if (tracePresentation) recordPresentation("dismiss",me);
        dismiss(me,hide,animated,completion);
      }));
  });
}
