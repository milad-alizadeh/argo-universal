#import "Server.h"
#import <dlfcn.h>
#import <objc/message.h>
#import <objc/runtime.h>

// iPhone 18 Pro, in points. The notch and home bar areas are that phone's own.
static const CGRect screen = {{0, 0}, {402, 874}};
static const UIEdgeInsets safe = {62, 0, 34, 0};
static const CGFloat corner = 62;

// Stands in for a server connection that does not exist here: answers every message with itself.
@interface Absent : NSObject
@end
@implementation Absent
+ (BOOL)resolveInstanceMethod:(SEL)name {
  return class_addMethod(self, name, imp_implementationWithBlock(^id(id me) { return me; }), "@@:");
}
@end

void phone_replace(Class owner, const char *name, id block) {
  Method method = class_getInstanceMethod(owner, sel_getUid(name));
  if (method) method_setImplementation(method, imp_implementationWithBlock(block));
  else fprintf(stderr, "ios-layout: no %s %s\n", class_getName(owner), name);
}

static void screenSize(void) {
  for (NSString *name in @[ @"bounds", @"_referenceBounds", @"_unjailedReferenceBounds",
                            @"_mainSceneReferenceBounds" ])
    if ([UIScreen instancesRespondToSelector:NSSelectorFromString(name)])
      phone_replace(UIScreen.class, name.UTF8String, ^CGRect(id me) { return screen; });
  for (NSString *name in @[ @"_interfaceOrientedMainSceneBounds", @"_mainSceneFrame" ])
    phone_replace(UIScreen.class, name.UTF8String, ^CGRect(id me) { return screen; });
  // The keyboard sizes itself from these.
  for (NSString *name in @[ @"_boundsForInterfaceOrientation:", @"_mainSceneBoundsForInterfaceOrientation:",
                            @"_unjailedReferenceBoundsForInterfaceOrientation:" ])
    phone_replace(UIScreen.class, name.UTF8String, ^CGRect(id me, NSInteger way) { return screen; });
  for (NSString *name in @[ @"nativeBounds", @"_nativeDisplayBounds", @"_unjailedReferenceBoundsInPixels" ])
    phone_replace(UIScreen.class, name.UTF8String, ^CGRect(id me) {
      return CGRectMake(0, 0, screen.size.width * 3, screen.size.height * 3);
    });
  // 460 pixels an inch at three pixels a point. The keyboard sizes its emoji and dictation
  // buttons in millimetres.
  phone_replace(UIScreen.class, "_pointsPerInch", ^CGFloat(id me) { return 460 / 3.; });
  phone_replace(UIScreen.class, "_nativePointsPerMillimeter", ^CGFloat(id me) { return 460 / 3. / 25.4; });
  for (NSString *name in @[ @"scale", @"_scale", @"nativeScale", @"_nativeScale" ])
    phone_replace(UIScreen.class, name.UTF8String, ^CGFloat(id me) { return 3; });
  phone_replace(UIScreen.class, "gamut", ^NSInteger(id me) { return UIDisplayGamutP3; });
}

// The Dynamic Island's place, which the status bar lays itself out around.
@interface PhoneIsland : NSObject
@end
@implementation PhoneIsland
- (CGRect)rect { return CGRectMake(153.67, 14, 94.67, 36.67); }
@end

// UIKit learns these from SpringBoard.
static void edges(void) {
  static PhoneIsland *island;
  island = [PhoneIsland new];
  phone_replace(UIScreen.class, "_exclusionArea", ^id(id me) { return island; });
  UIEdgeInsets (^insets)(id, BOOL) = ^UIEdgeInsets(id me, BOOL bar) { return safe; };
  phone_replace(UIWindow.class, "_sceneSafeAreaInsetsIncludingStatusBar:", insets);
  for (NSString *name in @[ @"_displayCornerRadius", @"_displayCornerRadiusIgnoringZoom",
                            @"_traitCollectionDisplayCornerRadius" ])
    phone_replace(UIScreen.class, name.UTF8String, ^CGFloat(id me) { return corner; });
}

// Keep every drawing context in this process. Its own default is the Mac's live WindowServer.
static void localContexts(void) {
  Class context = objc_getClass("CAContext");
  phone_replace(object_getClass(context), "remoteContextWithOptions:", ^id(id me, id options) {
    return ((id(*)(id, SEL, id))objc_msgSend)(me, sel_getUid("localContextWithOptions:"), options);
  });
}

// No dictation service runs here, and without these answers UIKit keeps asking for one.
static void noDictation(void) {
  phone_replace(object_getClass(objc_getClass("UIDictationController")), "dictationIsFunctional",
                ^BOOL(id me) { return NO; });
  phone_replace(objc_getClass("UIDictationConnection"),
                "dictationConnnectionDidChangeAvailability:", ^(id me, id connection) {});
}

// The screen keyboard. On a phone SpringBoard, BackBoard and a keyboard service each have a say
// in it; here UIKit draws it in this process.
static void screenKeyboard(void) {
  Class keyboard = objc_getClass("UIKeyboard"), focus = objc_getClass("_UIKeyboardFocusAssistant");
  // No hardware keyboard is attached. With no BackBoard to say so, UIKit would assume one.
  phone_replace(objc_getClass("UIKeyboardImpl"), "_shouldMinimizeForHardwareKeyboard",
                ^BOOL(id me) { return NO; });
  phone_replace(object_getClass(keyboard), "shouldMinimizeForHardwareKeyboard",
                ^BOOL(id me) { return NO; });
  // This scene is where key events end. UIKit waits for a server to say so before it hands the
  // field in focus to the keyboard.
  for (NSString *name in @[ @"isFinalSceneInDeferringTargetChain",
                            @"isAncestorOfDeferringTargetChain" ])
    phone_replace(focus, name.UTF8String, ^BOOL(id me) { return YES; });
  // No service shares one keyboard between apps, and none hosts the suggestions over the keys.
  phone_replace(object_getClass(objc_getClass("_UIRemoteKeyboards")), "enabled",
                ^BOOL(id me) { return NO; });
  phone_replace(objc_getClass("UIPredictionViewController"), "_lazilyCreateHostedView",
                ^(id me) {});
}

// A new install has not been asked for the camera yet. With no privacy service here, iOS would
// say the person refused.
static void cameraNotAsked(void) {
  Class camera = objc_getClass("AVCaptureDevice");
  if (camera)
    phone_replace(object_getClass(camera), "authorizationStatusForMediaType:",
                  ^NSInteger(id me, id kind) { return 0; });
}

// UIKit holds a new sheet or alert back until the scene's first commit is confirmed by a server.
static void presentNow(void) {
  for (Class owner in @[ UIViewController.class, UIPresentationController.class ])
    phone_replace(object_getClass(owner), "_shouldDeferTransitions", ^BOOL(id me) { return NO; });
}

UIWindowScene *phone_scene(void) {
  localContexts();
  screenSize();
  edges();
  noDictation();
  presentNow();
  cameraNotAsked();
  screenKeyboard();
  phone_clock();
  phone_display();
  static Absent *absent;
  absent = [Absent new];
  phone_replace(object_getClass(objc_getClass("BKSHIDEventDeliveryManager")), "sharedInstance",
          ^id(id me) { return absent; });
  void (*application)(Class) = dlsym(RTLD_DEFAULT, "UIApplicationInstantiateSingleton");
  application(UIApplication.class);
  // The app is always in front. React Native asks the application, SwiftUI the scene.
  phone_replace(UIScene.class, "activationState", ^NSInteger(id me) { return 0; });
  phone_replace(UIApplication.class, "applicationState", ^NSInteger(id me) { return 0; });
  id main = ((id(*)(id, SEL))objc_msgSend)(UIScreen.class, sel_getUid("mainScreen"));
  ((void (*)(id, SEL, CGFloat))objc_msgSend)(main, sel_getUid("_setScale:"), 3);
  ((void (*)(id, SEL))objc_msgSend)(main, sel_getUid("_updateTraits"));
  return ((id(*)(id, SEL, id, BOOL))objc_msgSend)(
      UIWindowScene.class, sel_getUid("_unassociatedWindowSceneForScreen:create:"), main, YES);
}

// A portal shows another layer, and an archive drops that link. Name both ends so that
// Composite.m can join them again. Names last from picture to picture, so no number is used twice.
static void namePortals(CALayer *layer) {
  static long count;
  if ([layer isKindOfClass:objc_getClass("CAPortalLayer")]) {
    CALayer *source = [layer valueForKey:@"sourceLayer"];
    if (source && ![source.name hasPrefix:@"source-"])
      source.name = [NSString stringWithFormat:@"source-%ld", ++count];
    if (source) layer.name = [@"portal-" stringByAppendingString:source.name];
  }
  for (CALayer *child in layer.sublayers) namePortals(child);
}

NSData *phone_layers(CALayer *layer) {
  namePortals(layer);
  NSData *(*encode)(CALayer *, NSDictionary *) = dlsym(RTLD_DEFAULT, "CAEncodeLayerTreeWithInfo");
  return encode(layer, nil);
}
