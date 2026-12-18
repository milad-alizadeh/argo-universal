#import <UIKit/UIKit.h>
#import <objc/runtime.h>

// In the local window scene UIKit 27.2 reduces both requested directions
// to zero. Preserve only explicit animated calls on the RN stack. Leave
// replacements, interactive transitions and UIKit's animator untouched.
__attribute__((constructor)) static void installPhoneNavigation(void) {
  Class cls = NSClassFromString(@"RNSNavigationController");
  SEL effective = NSSelectorFromString(@"_effectiveTransitionForTransition:");
  SEL state = NSSelectorFromString(@"_appearState");
  Method method = class_getInstanceMethod(cls,effective);
  if (!cls || !method || ![cls instancesRespondToSelector:state] ||
      strcmp(method_getTypeEncoding(method),"i20@0:8i16") != 0) return;
  __block __weak UINavigationController *active = nil;
  __block int requested = 0;
  int (*resolve)(id,SEL,int) = (void *)method_getImplementation(method);
  class_replaceMethod(cls,effective,imp_implementationWithBlock(^int(UINavigationController *nav,int direction) {
    int result = resolve(nav,effective,direction);
    if (result || active != nav || direction != requested) return result;
    UIWindow *window = nav.viewIfLoaded.window;
    if (!window.isKeyWindow || window.hidden || !window.windowScene ||
        window.windowScene.activationState != UISceneActivationStateForegroundActive ||
        !UIView.areAnimationsEnabled || UIAccessibilityIsReduceMotionEnabled() ||
        nav.transitionCoordinator || nav.interactivePopGestureRecognizer.state != UIGestureRecognizerStatePossible ||
        ((NSInteger (*)(id,SEL))[nav methodForSelector:state])(nav,state) != 2) return result;
    return direction;
  }),method_getTypeEncoding(method));

  SEL push = @selector(pushViewController:animated:);
  SEL pop = @selector(popViewControllerAnimated:);
  Method pm = class_getInstanceMethod(cls,push), bm = class_getInstanceMethod(cls,pop);
  void (*forward)(id,SEL,id,BOOL) = (void *)method_getImplementation(pm);
  id (*back)(id,SEL,BOOL) = (void *)method_getImplementation(bm);
  class_replaceMethod(cls,push,imp_implementationWithBlock(^(UINavigationController *nav,id vc,BOOL animate){
    UINavigationController *previous = active;
    int saved = requested;
    active = animate ? nav : nil;
    requested = 1;
    @try { forward(nav,push,vc,animate); }
    @finally { active = previous; requested = saved; }
  }),method_getTypeEncoding(pm));
  class_replaceMethod(cls,pop,imp_implementationWithBlock(^id(UINavigationController *nav,BOOL animate){
    UINavigationController *previous = active;
    int saved = requested;
    active = animate ? nav : nil;
    requested = 2;
    @try { return back(nav,pop,animate); }
    @finally { active = previous; requested = saved; }
  }),method_getTypeEncoding(bm));
}
