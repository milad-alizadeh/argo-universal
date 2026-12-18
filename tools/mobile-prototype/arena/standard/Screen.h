#pragma once
#import "RNSScreenState.h"
static inline facebook::react::Size RCTSizeFromCGSize(CGSize size){return {(float)size.width,(float)size.height};}
#import "Fabric.h"
#import <QuartzCore/QuartzCore.h>
#include <vector>
#define RNS_IGNORE_SUPER_CALL_BEGIN
#define RNS_IGNORE_SUPER_CALL_END
#define RNS_IPHONE_OS_VERSION_AVAILABLE(version) 0
#define RNS_REACT_SCROLL_VIEW_COMPONENT RCTScrollViewComponentView
#define RCTLogError(...) NSCAssert(NO,__VA_ARGS__)
#define RCT_EXPORT_MODULE()
#define RCT_ENUM_CONVERTER(t,map,fallback,accessor) +(t)t:(id)json {NSNumber *n=(map)[json];return n?(t)n.accessor:fallback;}
#ifndef REACT_NATIVE_VERSION_MINOR
#define REACT_NATIVE_VERSION_MINOR 86
#endif
enum {UIBlurEffectStyleExtraLight, UIBlurEffectStyleLight, UIBlurEffectStyleDark,
 UIBlurEffectStyleRegular=4, UIBlurEffectStyleProminent,
 UIBlurEffectStyleSystemUltraThinMaterial, UIBlurEffectStyleSystemThinMaterial, UIBlurEffectStyleSystemMaterial, UIBlurEffectStyleSystemThickMaterial, UIBlurEffectStyleSystemChromeMaterial,
 UIBlurEffectStyleSystemUltraThinMaterialLight, UIBlurEffectStyleSystemThinMaterialLight, UIBlurEffectStyleSystemMaterialLight, UIBlurEffectStyleSystemThickMaterialLight, UIBlurEffectStyleSystemChromeMaterialLight,
 UIBlurEffectStyleSystemUltraThinMaterialDark, UIBlurEffectStyleSystemThinMaterialDark, UIBlurEffectStyleSystemMaterialDark, UIBlurEffectStyleSystemThickMaterialDark, UIBlurEffectStyleSystemChromeMaterialDark};
#import "RNSEnums.h"
typedef NSInteger UIStatusBarStyle,UIStatusBarAnimation,UIModalPresentationStyle;
typedef NSUInteger UIInterfaceOrientationMask;
enum {UIInterfaceOrientationMaskPortrait=2,UIInterfaceOrientationMaskPortraitUpsideDown=4,UIInterfaceOrientationMaskLandscapeLeft=16,UIInterfaceOrientationMaskLandscapeRight=8,UIInterfaceOrientationMaskLandscape=24,UIInterfaceOrientationMaskAll=30,UIInterfaceOrientationMaskAllButUpsideDown=26};
enum {UIStatusBarAnimationNone,UIStatusBarAnimationFade,UIStatusBarAnimationSlide};
enum {UIModalPresentationFullScreen,UIModalPresentationPageSheet,UIModalPresentationFormSheet,UIModalPresentationCurrentContext,UIModalPresentationCustom,UIModalPresentationOverFullScreen,UIModalPresentationOverCurrentContext,UIModalPresentationAutomatic=-2};
enum {UIModalTransitionStyleCoverVertical,UIModalTransitionStyleFlipHorizontal,UIModalTransitionStyleCrossDissolve};
@protocol RNSViewControllerDelegate <NSObject>
@end
@protocol RNSOrientationProviding <NSObject>
-(RNSOrientation)evaluateOrientation;
@end
@protocol RNSScreenContentWrapperDelegate <NSObject>
@end
@protocol RNSScrollViewBehaviorOverriding <NSObject>
-(BOOL)shouldOverrideScrollViewContentInsetAdjustmentBehavior;
@end
@protocol RNSSafeAreaProviding <NSObject>
@end
@protocol RNSScrollEdgeEffectProviding <NSObject>
@end
@protocol RNSScreenContainerDelegate <NSObject>
-(void)markChildUpdated;
-(void)updateContainer;
@end
@protocol RCTEvent <NSObject>
@property(readonly) NSString *eventName;
@property(readonly) NSNumber *viewTag;
@end
@protocol UIAdaptivePresentationControllerDelegate, UIGestureRecognizerDelegate, UISheetPresentationControllerDelegate,RCTRNSScreenViewProtocol;
@class RNSViewInteractionManager,RNSScreenContentWrapper, RCTScrollViewComponentView,UITapGestureRecognizer,RCTSurfaceTouchHandler,UISheetPresentationController,UIPresentationController,UIGestureRecognizer,UITouch,UIScrollView;
@interface RCTConvert:NSObject
+(NSString*)NSString:(id)value;
@end
@interface RCTViewManager:NSObject
@end
namespace facebook::react {
struct State {using Shared=std::shared_ptr<const State>;};
struct EventQueue {enum class UpdateMode {unstable_Immediate,Asynchronous};};
struct RNSScreenShadowNode {struct ConcreteState:State {
using Shared=std::shared_ptr<const ConcreteState>;
void updateState(RNSScreenState,EventQueue::UpdateMode)const;
};};
struct RNSScreenComponentDescriptor {};
struct RNSScreenProps:Props {
 bool iosOrientationInheritanceFixEnabled=true;
 int fullScreenSwipeEnabled=0,fullScreenSwipeShadowEnabled=1,gestureEnabled=1,transitionDuration=0,hideKeyboardOnSwipe=0,customAnimationOnSwipe=0,gestureResponseDistance=0,preventNativeDismiss=0,activityState=0,swipeDirection=0,synchronousShadowStateUpdatesEnabled=0,ios26AllowInteractionsDuringTransition=0,statusBarHidden=0,homeIndicatorHidden=0,sheetGrabberVisible=0,sheetCornerRadius=0,sheetExpandsWhenScrolledToEdge=0,sheetInitialDetent=0,sheetLargestUndimmedDetent=-1,stackPresentation=0,stackAnimation=0,replaceAnimation=0,bottomScrollEdgeEffect=0,leftScrollEdgeEffect=0,rightScrollEdgeEffect=0,topScrollEdgeEffect=0;
 std::vector<float> sheetAllowedDetents;
 std::string statusBarStyle,statusBarAnimation,screenOrientation,screenId;
};
struct RNSScreenEventEmitter:EventEmitter {
 NSInteger tag;
 struct OnDismissed{int dismissCount;};
 using OnNativeDismissCancelled=OnDismissed;
 struct OnWillAppear{};struct OnWillDisappear{};struct OnAppear{};struct OnDisappear{};struct OnGestureCancel{};
 struct OnSheetDetentChanged {int index;bool isStable;};
 struct OnHeaderHeightChange {double headerHeight;};
 struct OnTransitionProgress {double progress;int closing,goingForward;};
 void onWillAppear(OnWillAppear)const;
 void onWillDisappear(OnWillDisappear)const;
 void onAppear(OnAppear)const;
 void onDisappear(OnDisappear)const;
 void onDismissed(OnDismissed)const;
 void onTransitionProgress(OnTransitionProgress)const;
 void onNativeDismissCancelled(OnNativeDismissCancelled)const {abort();}
 void onGestureCancel(OnGestureCancel)const {abort();}
 void onSheetDetentChanged(OnSheetDetentChanged)const {abort();}
 void onHeaderHeightChange(OnHeaderHeightChange)const;
};
}
#import "RNSScreen.h"
#import "Mobile.h"
#import "Support.h"
#if __has_include("RNSViewInteractionManager.h")
#import "RNSViewInteractionManager.h"
#endif
#import "RNSScreenViewEvent.h"
#import "RNSHeaderHeightChangeEvent.h"
#define RCTAssertParam(p) NSCAssert(p,@"missing argument")
#define RCT_NOT_IMPLEMENTED(method) method {abort();}
static inline NSString *RCTNormalizeInputEventName(NSString *name){return [name hasPrefix:@"on"]?[@"top" stringByAppendingString:[name substringFromIndex:2]]:name;}
@interface RNSScreen(PlatformSelectors)
-(BOOL)prefersStatusBarHidden;
@end
@interface RNSScreenView(PlatformSelectors)
-(void)willMoveToWindow:(UIWindow*)window;
-(void)updateState:(react::State::Shared const&)state oldState:(react::State::Shared const&)old;
@end

#if __has_include("RNSViewInteractionAware.h")
#import "RNSViewInteractionAware.h"
#endif
#import "Stack.h"
