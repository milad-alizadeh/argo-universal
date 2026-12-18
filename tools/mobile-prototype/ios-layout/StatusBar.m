// The status bar, Dynamic Island and home bar. On a phone SpringBoard puts them over the app.
// Here UIKit's and MaterialKit's own views for them go in a window that takes no touches.
#import "Server.h"
#import <dlfcn.h>
#import <objc/message.h>

static const CGRect island = {{153.67, 14}, {94.67, 36.67}};
static const CGRect homeBar = {{129, 861}, {144, 5}};
enum { wifiConnected = 5, noCellular = 1, batteryState = 0 };
// What the bar view takes.
enum { lightContent = 1, darkContent = 3 };

@interface PhoneBars : UIWindow
@end
@implementation PhoneBars
- (BOOL)isInternalWindow { return YES; }
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)_canAffectStatusBarAppearance { return NO; }
- (UIView *)hitTest:(CGPoint)point withEvent:(UIEvent *)event { return nil; }
@end

static PhoneBars *window;
static UIView *bar, *pill;
static double pillUntil;

// iOS 27 shows the home bar for a moment when an app opens or the bottom edge is touched, and
// hides it otherwise.
void phone_bar_touched(CGPoint point) {
  if (point.y > 874 - 34) pillUntil = CACurrentMediaTime() + 1;
}

static id entry(NSString *name) {
  Class owner = NSClassFromString([NSString stringWithFormat:@"_UIStatusBarData%@Entry", name]);
  id made = [owner new];
  [made setValue:@YES forKey:@"enabled"];
  return made;
}

// What the Simulator shows: the Mac's time, full Wi-Fi, no carrier and a full battery.
static id data(void) {
  NSDateFormatter *clock = [NSDateFormatter new];
  clock.dateFormat = [NSDateFormatter dateFormatFromTemplate:@"jmm" options:0 locale:clock.locale];
  id time = entry(@"String"), wifi = entry(@"Wifi"), phone = entry(@"Cellular");
  id battery = entry(@"Battery"), all = [objc_getClass("_UIStatusBarData") new];
  clock.AMSymbol = clock.PMSymbol = @"";
  NSString *now = [clock stringFromDate:NSDate.date];
  [time setValue:[now stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]
          forKey:@"stringValue"];
  [wifi setValue:@(wifiConnected) forKey:@"status"];
  [wifi setValue:@3 forKey:@"displayValue"];
  [phone setValue:@(noCellular) forKey:@"status"];
  [battery setValue:@100 forKey:@"capacity"];
  [battery setValue:@(batteryState) forKey:@"state"];
  [all setValue:time forKey:@"timeEntry"];
  [all setValue:time forKey:@"shortTimeEntry"];
  [all setValue:wifi forKey:@"wifiEntry"];
  [all setValue:phone forKey:@"cellularEntry"];
  [all setValue:battery forKey:@"mainBatteryEntry"];
  return all;
}

// MaterialKit's home bar is a backdrop filter that the Mac's renderer does not draw, so this one
// is a plain bar in the grey the Simulator shows over a light or a dark page.
static UIView *addHomeBar(UIView *page) {
  UIView *pill = [[UIView alloc] initWithFrame:homeBar];
  pill.layer.cornerRadius = homeBar.size.height / 2;
  [page addSubview:pill];
  return pill;
}

static void build(UIWindowScene *scene) {
  window = [[PhoneBars alloc] initWithWindowScene:scene];
  window.userInteractionEnabled = NO;
  window.windowLevel = 1e6;
  window.rootViewController = [UIViewController new];
  UIView *page = window.rootViewController.view;
  UIView *camera = [[UIView alloc] initWithFrame:island];
  camera.backgroundColor = UIColor.blackColor;
  camera.layer.cornerRadius = island.size.height / 2;
  camera.layer.cornerCurve = kCACornerCurveContinuous;
  bar = ((id(*)(id, SEL, NSInteger))objc_msgSend)([objc_getClass("_UIStatusBar") alloc],
                                                  sel_getUid("initWithStyle:"), 0);
  bar.frame = CGRectMake(0, 0, 402, 62);
  [page addSubview:camera];
  [page addSubview:bar];
  pill = addHomeBar(page);
  window.hidden = NO;
}

// Brought up to date for each picture: the time, and the style that the app's page asks for.
UIWindow *phone_bars(UIWindowScene *scene) {
  if (!window) build(scene);
  // No server resolves the page's wish here, so ask the page that owns the bar.
  UIWindow *front = scene.keyWindow;
  UIViewController *owner = ((id(*)(id, SEL))objc_msgSend)(
      front.rootViewController, sel_getUid("_effectiveStatusBarStyleViewController"));
  BOOL dark = front.traitCollection.userInterfaceStyle == UIUserInterfaceStyleDark;
  UIStatusBarStyle wish = owner.preferredStatusBarStyle;
  BOOL light = wish == UIStatusBarStyleDefault ? dark : wish == UIStatusBarStyleLightContent;
  ((void (*)(id, SEL, NSInteger))objc_msgSend)(bar, sel_getUid("setStyle:"),
                                                 light ? lightContent : darkContent);
  ((void (*)(id, SEL, id))objc_msgSend)(bar, sel_getUid("updateWithData:"), data());
  bar.hidden = owner.prefersStatusBarHidden;
  UIViewController *root = front.rootViewController;
  UIViewController *asked = ((id(*)(id, SEL))objc_msgSend)(
      root, sel_getUid("_effectiveHomeIndicatorAutoHiddenViewController"));
  // The keyboard covers the home bar's place, and iOS shows none over it.
  UIView *keys = ((id(*)(id, SEL))objc_msgSend)(objc_getClass("UIKeyboard"), sel_getUid("activeKeyboard"));
  BOOL typing = keys.window != nil;
  BOOL resting = CACurrentMediaTime() > pillUntil;
  pill.hidden = resting || typing || (asked ?: root).prefersHomeIndicatorAutoHidden;
  pill.backgroundColor = [UIColor colorWithWhite:dark ? 0.18 : 0.38 alpha:1];
  [window layoutIfNeeded];
  [CATransaction flush];
  return window;
}
