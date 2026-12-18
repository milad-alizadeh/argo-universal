#pragma once
#define MUTATION_PARENT_TAG(m) m.parentTag
namespace facebook::react {
struct RNSScreenStackComponentDescriptor {};
struct RNSScreenStackProps:Props {
 bool iosPreventReattachmentOfDismissedScreens=true,iosPreventReattachmentOfDismissedModals=true;
 int nativeContainerBackgroundColor=0;
};
struct RNSScreenStackEventEmitter:EventEmitter {
 struct OnFinishTransitioning {};
 void onFinishTransitioning(OnFinishTransitioning)const;
};
}
@protocol UINavigationControllerDelegate <NSObject>
@end
@protocol UIViewControllerTransitioningDelegate <NSObject>
@end
@protocol UIViewControllerAnimatedTransitioning <NSObject>
@end
@protocol UIViewControllerInteractiveTransitioning <NSObject>
@end
typedef NSInteger UINavigationControllerOperation,UIRectEdge;
enum {UINavigationControllerOperationPush=1,UINavigationControllerOperationPop=2,UIRectEdgeLeft=2,UIRectEdgeRight=8,UISemanticContentAttributeForceRightToLeft=4};
@interface UIPanGestureRecognizer:UIGestureRecognizer
-(CGPoint)translationInView:(UIView*)view;
-(CGPoint)velocityInView:(UIView*)view;
@end
@interface UIScreenEdgePanGestureRecognizer:UIPanGestureRecognizer
@property UIRectEdge edges;
@end
@interface RNSPercentDrivenInteractiveTransition:NSObject<UIViewControllerInteractiveTransitioning>
@end
@interface RNSScreenStackAnimator:NSObject<UIViewControllerAnimatedTransitioning>
+(BOOL)isCustomAnimation:(RNSScreenStackAnimation)animation;
-(instancetype)initWithOperation:(UINavigationControllerOperation)op;
@end
@interface UINavigationController(Stack)
@property(weak) id<UINavigationControllerDelegate> delegate;
@property(readonly) UIGestureRecognizer *interactivePopGestureRecognizer;
-(void)setViewControllers:(NSArray*)views animated:(BOOL)animated;
@end
@interface UIGestureRecognizer(Stack)
@property(weak) UIView *view;
-(CGPoint)locationInView:(UIView*)view;
@end
@interface UIView(Stack)
@property NSInteger semanticContentAttribute;
@property(strong) UIColor *backgroundColor;
-(void)layoutSubviews;
-(void)removeGestureRecognizer:(UIGestureRecognizer*)gesture;
@end
@class UIEvent;
@interface UIPress:NSObject
@end
enum {UIGestureRecognizerStateBegan=1,UIGestureRecognizerStateChanged,UIGestureRecognizerStateEnded,UIGestureRecognizerStateCancelled};
#define UITransitionContextFromViewKey @"from"
#define UITransitionContextToViewKey @"to"
static inline UIColor* RCTUIColorFromSharedColor(int){abort();}
@protocol RNSDismissibleModalProtocol
-(BOOL)isDismissible;
@end
@interface UIScrollView:UIView
@property(readonly) CGSize contentSize;
@property(readonly) UIPanGestureRecognizer *panGestureRecognizer;
-(BOOL)rnscreens_scrollToTop;
@end
@interface RNSTabsScreenViewController:UIViewController
@property(readonly) RNSTabsScreenViewController *tabScreenComponentView;
@property(readonly) BOOL shouldUseRepeatedTabSelectionPopToRootSpecialEffect,shouldUseRepeatedTabSelectionScrollToTopSpecialEffect;
-(void)clearTabsSpecialEffectsDelegateIfNeeded:(id)d;
-(void)setTabsSpecialEffectsDelegate:(id)d;
@end
@interface RNSPercentDrivenInteractiveTransition(Interactive)
-(void)setAnimationController:(id)c;
-(void)updateInteractiveTransition:(CGFloat)value;
-(void)cancelInteractiveTransition;
-(void)finishInteractiveTransition;
@end
@interface UIViewController(Stack)
@property(readonly) UIStatusBarAnimation preferredStatusBarUpdateAnimation;
@property(readonly) UIInterfaceOrientationMask supportedInterfaceOrientations;
@property NSInteger overrideUserInterfaceStyle;
@property(readonly,getter=isBeingDismissed) BOOL beingDismissed;
-(void)dismissViewControllerAnimated:(BOOL)animated completion:(void(^)(void))block;
-(void)removeFromParentViewController;
@end
@interface UINavigationController(Pop)
-(NSArray*)popToRootViewControllerAnimated:(BOOL)b;
@end
@interface UINavigationItem(Stack)
@property BOOL hidesBackButton;
@end
@interface UIView(Touch)
@property(readonly) NSInteger tag;
@property(readonly) BOOL isReactRootView;
-(CGPoint)convertPoint:(CGPoint)p toView:(UIView*)view;
-(UIView*)hitTest:(CGPoint)p withEvent:(UIEvent*)event;
-(void)prepareForRecycle;
@end
@interface RNSScreenStackHeaderConfig(Stack)
@property(readonly) BOOL shouldHeaderBeVisible;
+(void)willShowViewController:(UIViewController*)vc animated:(BOOL)b withConfig:(id)c;
-(void)updateHeaderStateInShadowTreeInContextOfNavigationBar:(id)bar;
@end
@interface UIPresentationController(Stack)
@property(readonly) UIViewController *presentedViewController;
@end
@interface RCTSurfaceTouchHandler(Stack)
-(void)rnscreens_cancelTouches;
@end
@interface RNSScreenStackView(Mount)
-(void)updateContainer;
-(void)mountingTransactionWillMount:(const react::MountingTransaction&)tx withSurfaceTelemetry:(const react::SurfaceTelemetry&)telemetry;
-(void)navigationController:(UINavigationController*)nav willShowViewController:(UIViewController*)vc animated:(BOOL)animated;
-(void)navigationController:(UINavigationController*)nav didShowViewController:(UIViewController*)vc animated:(BOOL)animated;
@end
