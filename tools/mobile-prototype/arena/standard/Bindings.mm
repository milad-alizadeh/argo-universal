// UIKit subset for a single, portrait, headerless push navigation controller.
// Unavailable selectors on unused classes intentionally fail on first use.
#import <objc/runtime.h>
extern void record(NSInteger,NSString *);
static RNSScreenStackView *container;
static NSMutableArray<RNSScreenView*> *screens;
static UIStatusBarManager *status;
static UIWindowScene *scene;
static RNSNavigationController *controller;
@implementation UIStatusBarManager
@end
@implementation UIWindowScene
@end
@implementation UIWindow(Screen)
-(UIWindowScene*)windowScene {return scene;}
@end
@implementation UIApplication(Screen)
-(CGRect)statusBarFrame {return status.statusBarFrame;}
@end

@implementation UIView(Screen)
-(BOOL)isDescendantOfView:(UIView*)ancestor {
  for(UIView *node=self;node;node=node.superview)if(node==ancestor)return YES;
  return NO;
}
// The portrait stack uses untranslated bounds and no view transforms.
-(CGPoint)convertPoint:(CGPoint)point toView:(UIView*)ancestor {
  for(UIView *node=self;node!=ancestor;node=node.superview){
    NSAssert(node,@"Only conversion to an ancestor is supported");
    point.x+=node.frame.origin.x-node.bounds.origin.x;
    point.y+=node.frame.origin.y-node.bounds.origin.y;
  }
  return point;
}
-(UIView*)superview {
  if([self isKindOfClass:RNSScreenView.class])return [objc_getAssociatedObject(self,_cmd) anyObject];
  return self.reactSuperview;
}
-(UIWindow*)window {return self.reactViewController.window ?: self.superview.window;}
-(NSArray*)subviews {return objc_getAssociatedObject(self,@selector(addSubview:))?:@[];}
-(BOOL)isReactRootView {return self==UIApplication.sharedApplication.keyWindow.rootViewController.view;}
-(void)layoutSubviews {}
-(void)addGestureRecognizer:(UIGestureRecognizer*)g {
  NSMutableArray *items=objc_getAssociatedObject(self,_cmd)?:[NSMutableArray new];
  [items addObject:g];
  objc_setAssociatedObject(self,_cmd,items,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}
-(void)removeFromSuperview {
  NSMutableArray *children=objc_getAssociatedObject(self.superview,@selector(addSubview:));
  [children removeObjectIdenticalTo:self];
  if([self isKindOfClass:RNSScreenView.class])objc_setAssociatedObject(self,@selector(superview),nil,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  else self.reactSuperview=nil;
}
-(UIView*)snapshotViewAfterScreenUpdates:(BOOL)flag {
  // Pixels live in the frozen outgoing display list in paint.m.
  UIView *snapshot=[UIView new];
  snapshot.frame=self.frame;
  return snapshot;
}
-(NSArray*)reactSubviews {return self.subviews;}
-(BOOL)isFirstResponder {return NO;}
-(CGRect)frame {return [objc_getAssociatedObject(self,@selector(frame)) rectValue];}
-(NSUInteger)autoresizingMask {return [objc_getAssociatedObject(self,_cmd) unsignedIntegerValue];}
-(void)setAutoresizingMask:(NSUInteger)mask {
  NSAssert(!(mask & ~(UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight)),@"Unsupported flexible margins");
  objc_setAssociatedObject(self,@selector(autoresizingMask),@(mask),OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}
-(void)setFrame:(CGRect)r {
  CGSize previous=self.frame.size;
  objc_setAssociatedObject(self,@selector(frame),[NSValue valueWithRect:r],OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  if(CGSizeEqualToSize(previous,r.size)) return;
  for(UIView *child in self.subviews){
    NSUInteger mask=child.autoresizingMask;
    if(!mask)continue;
    CGRect frame=child.frame;
    if(mask&UIViewAutoresizingFlexibleWidth)frame.size.width+=r.size.width-previous.width;
    if(mask&UIViewAutoresizingFlexibleHeight)frame.size.height+=r.size.height-previous.height;
    child.frame=frame;
  }
}
-(CGRect)bounds {return (CGRect){CGPointZero,self.frame.size};}
-(void)setNeedsLayout {objc_setAssociatedObject(self,_cmd,@YES,OBJC_ASSOCIATION_RETAIN_NONATOMIC);}
-(UIEdgeInsets)safeAreaInsets {return {};}
-(void)setUserInteractionEnabled:(BOOL)enabled {objc_setAssociatedObject(self,@selector(userInteractionEnabled),@(enabled),OBJC_ASSOCIATION_RETAIN_NONATOMIC);}
-(BOOL)userInteractionEnabled {return ![objc_getAssociatedObject(self,_cmd) isEqual:@NO];}
@end
@implementation UIViewController(Screen)
-(UIViewController*)presentedViewController {return nil;}
-(UIViewController*)presentingViewController {return nil;}
-(BOOL)isBeingPresented {return NO;}
-(BOOL)isBeingDismissed {return NO;}

-(NSArray*)childViewControllers {return @[];}
-(void)viewDidLayoutSubviews {}
-(void)setModalInPresentation:(BOOL)value {objc_setAssociatedObject(self,@selector(modalInPresentation),@(value),OBJC_ASSOCIATION_RETAIN_NONATOMIC);}
-(BOOL)modalInPresentation {return [objc_getAssociatedObject(self,_cmd) boolValue];}
@end
@implementation UINavigationController(Screen)
-(BOOL)isNavigationBarHidden {return YES;}
@end
void installInitialPair(UINavigationController*,NSArray<UIViewController*>*);
@implementation UINavigationController(Stack)
-(id)delegate {return [objc_getAssociatedObject(self,_cmd) anyObject];}
-(void)setDelegate:(id)d {
  NSHashTable *weak=[NSHashTable weakObjectsHashTable];
  [weak addObject:d];
  objc_setAssociatedObject(self,@selector(delegate),weak,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}
-(UIGestureRecognizer*)interactivePopGestureRecognizer {
  UIGestureRecognizer *g=objc_getAssociatedObject(self,_cmd)?:[UIPanGestureRecognizer new];
  objc_setAssociatedObject(self,_cmd,g,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  return g;
}
-(void)setViewControllers:(NSArray*)views animated:(BOOL)animated {
  if([views isEqual:self.viewControllers])return;
  NSAssert(!animated&&views.count<=2&&![self.topViewController isKindOfClass:RNSScreen.class],@"Unsupported replacement");
  if(views.count==2){installInitialPair(self,views);return;}
  self.viewControllers=@[];
  if(views.count)[self pushViewController:views.lastObject animated:NO];
}
@end
void standardShow(UIViewController *vc,bool before,BOOL animated){
  RNSScreenStackView *delegate=(id)controller.delegate;
  if(before){
    // React ownership belongs to the stack. UIKit containment belongs to its controller.
    UIView *view=vc.view;
    NSMutableArray *children=objc_getAssociatedObject(controller.view,@selector(addSubview:))?:[NSMutableArray new];
    if(![children containsObject:view])[children addObject:view];
    objc_setAssociatedObject(controller.view,@selector(addSubview:),children,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    NSHashTable *weak=[NSHashTable weakObjectsHashTable];
    [weak addObject:controller.view];
    objc_setAssociatedObject(view,@selector(superview),weak,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
#if REACT_NATIVE_VERSION_MINOR >= 88
    [view didMoveToWindow];
#endif
    [delegate navigationController:controller willShowViewController:vc animated:animated];
  }
  else [delegate navigationController:controller didShowViewController:vc animated:animated];
}
void retireStandard(UIViewController *vc){[vc.view removeFromSuperview];[[(RNSScreen*)vc screenView] invalidate];}
@implementation RNSPercentDrivenInteractiveTransition
@end
@implementation RNSScreenStackAnimator
@end
@implementation UISearchController
@end
@implementation UIScrollView
@end
@implementation RNSTabsScreenViewController
@end
@implementation UIPanGestureRecognizer
@end
@implementation UIScreenEdgePanGestureRecognizer
@end
@implementation RNSScreenWindowTraits
+(void)updateWindowTraits {
  RNSScreen *top=(id)controller.topViewController;
  status.statusBarFrame=[top prefersStatusBarHidden]?CGRectZero:CGRectMake(0,0,controller.view.frame.size.width,0);
}
@end
@implementation RNSScrollViewFinder
+(UIScrollView*)findScrollViewInFirstDescendantChainFrom:(UIView*)v {
  for(UIView *child=v;child;child=child.subviews.firstObject)
    if([child isKindOfClass:RCTScrollViewComponentView.class])abort();
  return nil;
}
@end
@implementation RNSScrollEdgeEffectApplicator
+(void)applyToScrollView:(UIScrollView*)scroll withProvider:(id)provider {if(scroll)abort();}
@end
@implementation RCTConvert
+(NSString*)NSString:(id)value {return [value isKindOfClass:NSString.class]?value:nil;}
@end
@implementation RNSConvert
+(RNSOptionalBoolean)RNSOptionalBooleanFromRNSFullScreenSwipeEnabledCppEquivalent:(int)v {return (RNSOptionalBoolean)v;}
+(NSDictionary*)gestureResponseDistanceDictFromCppStruct:(int)v {if(v)abort();return @{};}
+(RNSScreenSwipeDirection)RNSScreenSwipeDirectionFromCppEquivalent:(int)v {return (RNSScreenSwipeDirection)v;}
+(RNSScreenStackAnimation)RNSScreenStackAnimationFromCppEquivalent:(int)v {return (RNSScreenStackAnimation)v;}
@end

// Class identity for type checks and linkage only. No support for sheets,
// gesture input, device orientation, scroll effects or a native header.
@implementation RCTRootComponentView
@end
@implementation RCTViewManager
@end
@implementation RCTScrollViewComponentView
@end
@implementation RCTSurfaceTouchHandler
@end
@implementation RNSModalScreen
@end
@implementation RNSScreenContentWrapper
@end
@implementation RNSScreenStackHeaderConfig
+(void)willShowViewController:(UIViewController*)vc animated:(BOOL)b withConfig:(id)c {if(c)abort();}
@end
@implementation RNSScrollViewHelper
@end
@implementation RNSTabBarController
@end
@implementation UIDevice
@end
@implementation UISheetPresentationControllerDetent
@end
@implementation UIGestureRecognizer
-(instancetype)initWithTarget:(id)t action:(SEL)selector {return [super init];}
@end
@implementation UITapGestureRecognizer
@end


namespace rnscreens::conversion {
RNSOrientation RNSOrientationFromUIInterfaceOrientationMask(UIInterfaceOrientationMask){abort();}
}
namespace facebook::react {
void RNSScreenStackEventEmitter::onFinishTransitioning(OnFinishTransitioning)const {fprintf(stderr,"source RNSScreenStack finish\n");}
void RNSScreenEventEmitter::onWillAppear(OnWillAppear)const {record(tag,@"WillAppear");}
void RNSScreenEventEmitter::onWillDisappear(OnWillDisappear)const {record(tag,@"WillDisappear");}
void RNSScreenEventEmitter::onAppear(OnAppear)const {record(tag,@"Appear");}
void RNSScreenEventEmitter::onDisappear(OnDisappear)const {record(tag,@"Disappear");}
void RNSScreenEventEmitter::onDismissed(OnDismissed e)const {
  NSCAssert(e.dismissCount==1,@"Only single-pop supported");
  record(tag,@"Dismiss");
}
void RNSScreenEventEmitter::onTransitionProgress(OnTransitionProgress e)const {
  extern void queueProgress(NSInteger,double,int,int);
  queueProgress(tag,e.progress,e.closing,e.goingForward);
  fprintf(stderr,"source RNSScreen progress %ld %.3f closing %d forward %d\n",tag,e.progress,e.closing,e.goingForward);
}
void RNSScreenEventEmitter::onHeaderHeightChange(OnHeaderHeightChange h)const {if(h.headerHeight!=0)abort();}
void RNSScreenShadowNode::ConcreteState::updateState(RNSScreenState value,EventQueue::UpdateMode)const {
  fprintf(stderr,"source RNSScreen bounds %.1f %.1f %.1f %.1f\n",value.frameSize.width,value.frameSize.height,value.contentOffset.x,value.contentOffset.y);
}
}

UINavigationController *attachStandard(UIWindow *window) {
#if REACT_NATIVE_VERSION_MINOR >= 88
  RCTRootComponentView *root=[RCTRootComponentView new];
  root.reactViewController=window.rootViewController;
  window.rootViewController.view=root;
#endif
  scene=[UIWindowScene new];
  scene.statusBarManager=status=[UIStatusBarManager new];
  screens=[NSMutableArray new];
  container=[[RNSScreenStackView alloc] initWithFrame:CGRectMake(0,0,393,760)];
  controller=(id)container.reactViewController;
  [container updateEventEmitter:std::make_shared<react::RNSScreenStackEventEmitter>()];
  [window.rootViewController.view addSubview:container];
  [container layoutSubviews];
  return controller;
}
void changeStandard(NSInteger delta,NSInteger tag,NSDictionary *config,bool commit) {
  RNSScreenView *v;
  if(delta>0){
    v=[[RNSScreenView alloc] initWithFrame:controller.view.frame];
    v.frame=controller.view.frame;
    v.tag=tag;
    [screens addObject:v];
    auto emitter=std::make_shared<react::RNSScreenEventEmitter>();
    emitter->tag=tag;
    [v updateEventEmitter:emitter];
    auto props=std::make_shared<react::RNSScreenProps>();
    props->activityState=[config[@"active"] intValue];
    props->screenId=std::to_string(tag);
    props->gestureEnabled=[config[@"gesture"] boolValue];
    props->ios26AllowInteractionsDuringTransition=[config[@"allowInteractions"] boolValue];
    props->preventNativeDismiss=[config[@"preventDismiss"] boolValue];
    props->transitionDuration=[config[@"duration"] intValue];
    props->hideKeyboardOnSwipe=[config[@"hideKeyboard"] boolValue];
    [v updateProps:props oldProps:nullptr];
    [v finalizeUpdates:RNComponentViewUpdateMaskProps];
    [v updateState:std::make_shared<react::RNSScreenShadowNode::ConcreteState>() oldState:nullptr];
    [v updateLayoutMetrics:{controller.view.frame} oldLayoutMetrics:{}];
    if([v respondsToSelector:@selector(willMoveToWindow:)])[v willMoveToWindow:controller.window];
    [container mountChildComponentView:v index:screens.count-1];
  }else{
    v=screens.lastObject;
    react::MountingTransaction tx{{{react::ShadowViewMutation::Delete,(int)container.tag,{(int)v.tag}}}};
    [container mountingTransactionWillMount:tx withSurfaceTelemetry:{}];
    [container unmountChildComponentView:v index:screens.count-1];
    [screens removeLastObject];
  }
  if(!commit)return;
  [container updateContainer];
  [controller.topViewController viewDidLayoutSubviews];
  fprintf(stderr,"source native mount %s %s %s %ld depth %lu\n",object_getClassName(container),object_getClassName(v),object_getClassName(v.controller),v.tag,screens.count);
}
