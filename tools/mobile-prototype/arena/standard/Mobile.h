#pragma once
@protocol UIAdaptivePresentationControllerDelegate <NSObject>
@end
@protocol UIGestureRecognizerDelegate <NSObject>
@end
@protocol UISheetPresentationControllerDelegate <NSObject>
@end
@protocol RCTRNSScreenViewProtocol <NSObject>
@end
@protocol UIViewControllerTransitionCoordinatorContext <NSObject>
-(UIView*)containerView;
@end
@protocol UIViewControllerTransitionCoordinator <NSObject>
-(id)viewForKey:(NSString*)key;
@property(readonly) BOOL isInteractive,isAnimated;
-(void)animateAlongsideTransition:(void(^)(id<UIViewControllerTransitionCoordinatorContext>))animation completion:(void(^)(id<UIViewControllerTransitionCoordinatorContext>))completion;
@end
@interface UIStatusBarManager:NSObject
@property CGRect statusBarFrame;
@end
@interface UIWindowScene:NSObject
@property(strong) UIStatusBarManager *statusBarManager;
@end
@interface UIWindow(Screen)
@property(readonly) UIWindowScene *windowScene;
@end
@interface UIApplication(Screen)
@property(readonly) CGRect statusBarFrame;
@end
enum { UIViewAutoresizingFlexibleWidth=2, UIViewAutoresizingFlexibleHeight=16 };
@interface UIView(Screen)
@property NSUInteger autoresizingMask;
@property BOOL userInteractionEnabled;
@property CGRect frame;
@property(readonly) CGRect bounds;
@property(readonly) UIWindow *window;
@property(readonly) NSArray<UIView*> *subviews;
@property(readonly) UIView *superview;
@property(readonly) UIEdgeInsets safeAreaInsets;
@property(readonly) CALayer *layer;
@property CGFloat alpha;
@property(readonly) BOOL isFirstResponder;
-(UIView*)snapshotViewAfterScreenUpdates:(BOOL)flag;
-(void)removeFromSuperview;
-(void)setNeedsLayout;
-(void)safeAreaInsetsDidChange;
-(void)addGestureRecognizer:(UIGestureRecognizer*)recognizer;
-(BOOL)isDescendantOfView:(UIView*)view;
-(NSArray*)reactSubviews;
-(RCTSurfaceTouchHandler*)rnscreens_findTouchHandlerInAncestorChain;
@end
@interface UISearchController:NSObject
@property BOOL active;
@end
@interface UINavigationItem:NSObject
@property(strong) UISearchController *searchController;
@end
@interface UIViewController(Screen)
@property NSInteger modalPresentationStyle,modalTransitionStyle;
@property BOOL modalInPresentation;
@property(readonly) id<UIViewControllerTransitionCoordinator> transitionCoordinator;
@property(readonly) UIViewController *presentedViewController,*presentingViewController;
@property(readonly) NSArray<UIViewController*> *childViewControllers;
@property(readonly) UIPresentationController *presentationController;
@property(readonly) UISheetPresentationController *sheetPresentationController;
@property(readonly) UINavigationItem *navigationItem;
-(BOOL)isBeingDismissed;
-(BOOL)isBeingPresented;
-(void)viewDidLayoutSubviews;
-(UIViewController*)childViewControllerForStatusBarStyle;
-(void)presentViewController:(UIViewController*)controller animated:(BOOL)animated completion:(void(^)(void))completion;
@end
@interface UINavigationController(Screen)
@property(getter=isNavigationBarHidden) BOOL navigationBarHidden;
@property(readonly) UIView *navigationBar;
-(void)setNavigationBarHidden:(BOOL)hidden animated:(BOOL)animated;
@end
@interface UIPresentationController:NSObject
@property(weak) id delegate;
@property(readonly) UIView *containerView,*presentedView;
@end
@interface UIGestureRecognizer:NSObject
@property(weak) id delegate;
@property BOOL cancelsTouchesInView;
@property NSInteger state;
-(instancetype)initWithTarget:(id)t action:(SEL)selector;
@end
@interface UITapGestureRecognizer:UIGestureRecognizer
@end
@interface UITouch:NSObject
@property(readonly) UIView *view;
@end
enum {UIGestureRecognizerStateRecognized=3,UIUserInterfaceIdiomPad=1,UISheetPresentationControllerAutomaticDimension=-1};
@interface UIDevice:NSObject
+(instancetype)currentDevice;
@property(readonly) NSInteger userInterfaceIdiom;
-(void)beginGeneratingDeviceOrientationNotifications;
-(void)endGeneratingDeviceOrientationNotifications;
@end
typedef NSString *UISheetPresentationControllerDetentIdentifier;
static NSString *const UISheetPresentationControllerDetentIdentifierLarge=@"large",*const UISheetPresentationControllerDetentIdentifierMedium=@"medium";
@interface UISheetPresentationControllerDetent:NSObject
+(instancetype)largeDetent;
+(instancetype)mediumDetent;
@property(readonly) NSString *identifier;
@end
@interface UISheetPresentationController:UIPresentationController
@property(copy) NSString *selectedDetentIdentifier,*largestUndimmedDetentIdentifier;
@property(copy) NSArray<UISheetPresentationControllerDetent*> *detents;
@property CGFloat preferredCornerRadius;
@property BOOL prefersGrabberVisible,prefersScrollingExpandsWhenScrolledToEdge;
-(void)animateChanges:(void(^)(void))block;
@end
// This factory returns the real CADisplayLink supplied by the host NSView.
@interface MobileDisplayLink:NSObject
+(instancetype)displayLinkWithTarget:(id)target selector:(SEL)selector;
@end
@interface MobileDisplayLink(Instance)
-(void)addToRunLoop:(NSRunLoop*)loop forMode:(NSString*)mode;
-(void)setPaused:(BOOL)paused;
-(void)invalidate;
@end
#define CADisplayLink MobileDisplayLink
