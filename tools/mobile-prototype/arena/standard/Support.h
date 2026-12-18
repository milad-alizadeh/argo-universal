#pragma once
enum {RNComponentViewUpdateMaskProps=1};
static NSString *const RNSSafeAreaDidChange=@"RNSSafeAreaDidChange";
@protocol RNSTabsSpecialEffectsSupporting <NSObject>
@end
@interface RCTRootComponentView:UIView
@end
@interface RCTScrollViewComponentView:UIView
@end
@interface RCTSurfaceTouchHandler:NSObject
-(void)attachToView:(UIView*)v;
-(void)detachFromView:(UIView*)v;
@end
@interface RNSScreenContentWrapper:UIView
-(void)triggerDelegateUpdate;
-(BOOL)coerceChildScrollViewComponentSizeToSize:(CGSize)size;
@property(weak) id delegate;
-(instancetype)childRCTScrollViewComponentAndContentContainer;
@property(readonly) RCTScrollViewComponentView *scrollViewComponent;
@end
@interface RNSScreenStackHeaderConfig:UIView
@property BOOL largeTitle,translucent,show;
@property(weak) RNSScreenView *screenView;
@end
@interface RNSTabBarController:UIViewController
@end
#import "RNSScreenStack.h"
@interface RNSModalScreen:RNSScreenView
@end
@interface RNSScreenWindowTraits:NSObject
+(void)updateWindowTraits;
+(void)assertViewControllerBasedStatusBarAppearenceSet;
+(void)updateStatusBarAppearance;
+(void)enforceDesiredDeviceOrientation;
+(void)updateHomeIndicatorAutoHidden;
+(UIStatusBarStyle)statusBarStyleForRNSStatusBarStyle:(RNSStatusBarStyle)style;
@end
@interface RNSScrollViewFinder:NSObject
+(UIScrollView*)findScrollViewInFirstDescendantChainFrom:(UIView*)v;
@end
@interface RNSScrollEdgeEffectApplicator:NSObject
+(void)applyToScrollView:(UIScrollView*)scroll withProvider:(id)provider;
@end
@interface RNSScrollViewHelper:NSObject
+(void)overrideScrollViewBehaviorInFirstDescendantChainFrom:(UIView*)view;
@end
@interface RNSConvert:NSObject
+(RNSOptionalBoolean)RNSOptionalBooleanFromRNSFullScreenSwipeEnabledCppEquivalent:(int)v;
+(NSDictionary*)gestureResponseDistanceDictFromCppStruct:(int)v;
+(RNSScreenSwipeDirection)RNSScreenSwipeDirectionFromCppEquivalent:(int)v;
+(NSArray*)detentFractionsArrayFromVector:(const std::vector<float>&)v;
+(RNSScreenStackPresentation)RNSScreenStackPresentationFromCppEquivalent:(int)v;
+(RNSScreenStackAnimation)RNSScreenStackAnimationFromCppEquivalent:(int)v;
+(RNSScreenReplaceAnimation)RNSScreenReplaceAnimationFromCppEquivalent:(int)v;
+(RNSScrollEdgeEffect)RNSScrollEdgeEffectFromScreenBottomScrollEdgeEffectCppEquivalent:(int)v;
+(RNSScrollEdgeEffect)RNSScrollEdgeEffectFromScreenLeftScrollEdgeEffectCppEquivalent:(int)v;
+(RNSScrollEdgeEffect)RNSScrollEdgeEffectFromScreenRightScrollEdgeEffectCppEquivalent:(int)v;
+(RNSScrollEdgeEffect)RNSScrollEdgeEffectFromScreenTopScrollEdgeEffectCppEquivalent:(int)v;
@end
namespace rnscreens::conversion {RNSOrientation RNSOrientationFromUIInterfaceOrientationMask(UIInterfaceOrientationMask mask);}
