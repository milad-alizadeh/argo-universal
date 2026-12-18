#import <objc/runtime.h>
#ifdef STANDARD_ONLY
#import "Fabric.h"
namespace react = facebook::react;
#else
#import <RNSStackNavigationController.h>
#import <RNSStackHostComponentView.h>
#import <RNSStackScreenComponentView.h>
#import "RNSStackScreenController.h"
#endif
#import <QuartzCore/QuartzCore.h>
#import "../standard/Transition.h"
extern "C" void wake(void);

static NSMutableArray<NSString*> *events;
namespace facebook::react {
void queueProgress(NSInteger tag,double progress,int closing,int forward) {
  [events addObject:[NSString stringWithFormat:@"%ld Progress %.8f %d %d",tag,progress,closing,forward]];
  wake();
}
}
void record(NSInteger tag, NSString *kind) {
  NSString *value=[NSString stringWithFormat:@"%ld %@",tag,kind];
  fprintf(stderr,"source stack %.6f %s\n",CACurrentMediaTime(),value.UTF8String);
  [events addObject:value];
}
extern "C" bool next_stack_event(char *out,int cap){
  @autoreleasepool {
    if(!events.count)return false;
    if(![events.firstObject getCString:out maxLength:cap encoding:NSUTF8StringEncoding])abort();
    [events removeObjectAtIndex:0];
    return true;
  }
}
@implementation UIApplication
+(instancetype)sharedApplication {
  static UIApplication *app;
  NSCAssert([NSThread isMainThread],@"UI off main thread");
  if(!app)app=[UIApplication new];
  return app;
}
@end
@implementation UIWindow
-(void)makeKeyAndVisible {
  NSAssert(self.rootViewController!=nil,@"Missing window root");
  UIApplication.sharedApplication.keyWindow=self;
  self.rootViewController.window=self;
  [self.rootViewController viewWillAppear:NO];
  [self.rootViewController viewDidAppear:NO];
}
@end

UINavigationController *attachStandard(UIWindow *);
void changeStandard(NSInteger,NSInteger,NSDictionary *,bool);
static UINavigationController *nav;
static bool standard;
void standardShow(UIViewController*,bool,BOOL);
void retireStandard(UIViewController*);
static BOOL animating;
@implementation UIView(Containment)
-(UIView*)reactSuperview {return [objc_getAssociatedObject(self,@selector(reactSuperview)) anyObject];}
-(UIViewController*)reactViewController {return [objc_getAssociatedObject(self,@selector(reactViewController)) anyObject];}
-(void)setReactSuperview:(UIView*)view {
  NSHashTable *weak=[NSHashTable weakObjectsHashTable];
  [weak addObject:view];
  objc_setAssociatedObject(self,@selector(reactSuperview),weak,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}
-(void)setReactViewController:(UIViewController*)controller {
  NSHashTable *weak=[NSHashTable weakObjectsHashTable];
  [weak addObject:controller];
  objc_setAssociatedObject(self,@selector(reactViewController),weak,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
}
-(void)addSubview:(UIView*)child {
  NSAssert(child&&!child.reactSuperview,@"Invalid child view");
  child.reactSuperview=self;
  NSMutableArray *children=objc_getAssociatedObject(self,_cmd);
  if(!children){
    children=[NSMutableArray new];
    objc_setAssociatedObject(self,_cmd,children,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
  [children addObject:child];
  [child didMoveToWindow];
}
-(void)didMoveToWindow {}
@end

@implementation UIViewController(Containment)
-(void)addChildViewController:(UIViewController*)child {
  NSAssert(!child.parentViewController && self.window,@"Expected attached parent");
  [child willMoveToParentViewController:self];
  child.parentViewController=self;
  child.window=self.window;
  objc_setAssociatedObject(self,_cmd,child,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
#ifndef STANDARD_ONLY
  if([child isKindOfClass:RNSStackNavigationController.class])nav=(id)child;
#endif
}
@end
@implementation UIViewController {
  BOOL movingIn,movingOut;
  enum {Hidden,Appearing,Visible,Disappearing} phase;
}
-(instancetype)init {
  if((self=[super init])){
    self.view=[UIView new];
    self.view.reactViewController=self;
  }
  return self;
}
-(instancetype)initWithNibName:(NSString*)name bundle:(NSBundle*)bundle {
  NSAssert(!name&&!bundle,@"Nibs unsupported");
  return [super init];
}
-(UINavigationController*)navigationController {
  for(UIViewController *p=self.parentViewController;p;p=p.parentViewController)
    if([p isKindOfClass:UINavigationController.class])return (UINavigationController*)p;
  return nil;
}
-(BOOL)isMovingToParentViewController {return movingIn;}
-(BOOL)isMovingFromParentViewController {return movingOut;}
-(void)willMoveToParentViewController:(UIViewController*)parent {
  NSAssert(!movingIn&&!movingOut && !!parent!=!!self.parentViewController,@"Invalid reparent");
  movingIn=parent!=nil; movingOut=parent==nil;
}
-(void)didMoveToParentViewController:(UIViewController*)parent {
  NSAssert(parent==self.parentViewController && (parent?movingIn:movingOut),@"Unbalanced containment");
  movingIn=movingOut=NO;
}
-(void)viewWillAppear:(BOOL)animated {
  NSAssert(phase==Hidden&&self.window,@"Cannot appear");
  phase=Appearing;
}
-(void)viewDidAppear:(BOOL)animated {
  NSAssert(phase==Appearing,@"Unbalanced appearance");
  phase=Visible;
}
-(void)viewWillDisappear:(BOOL)animated {
  NSAssert(phase==Visible,@"Cannot disappear");
  phase=Disappearing;
}
-(void)viewDidDisappear:(BOOL)animated {
  NSAssert(phase==Disappearing,@"Unbalanced disappearance");
  phase=Hidden;
}
@end

static int direction;
static bool reduced, awaitingCommit;
extern "C" void set_reduced(bool enabled) {
  NSCAssert(!direction && !awaitingCommit,@"Motion changed during transition");
  reduced = enabled;
}
extern "C" bool pending_instant(void) { return awaitingCommit; }
extern "C" void settled_instant(void) { awaitingCommit = false; }
#ifdef STANDARD_ONLY
extern "C" void unmount_picker(void), unmount_toggle(void);
#endif
static UIViewController *leaving;

// The first setViewControllers transaction attaches the covered root without
// sending appearance callbacks. Only the top participates in finish_stack.
void installInitialPair(UINavigationController *owner,NSArray<UIViewController*> *views) {
  NSCAssert(owner==nav && owner.window && !direction && views.count==2,@"Invalid initial stack");
  UIViewController *root=views.firstObject,*top=views.lastObject;
  NSCAssert(root!=top&&!root.parentViewController&&!top.parentViewController,@"Already attached");
  for(UIViewController *vc in views){
    [vc willMoveToParentViewController:owner];
    vc.parentViewController=owner;
  }
  owner.viewControllers=views;
  [root didMoveToParentViewController:owner];
  top.window=owner.window;
  direction=1;
  animating=NO;
  leaving=nil;
  fprintf(stderr,"source native initial depth 2 top %ld\n",[(RNSReactBaseView*)top.view tag]);
  standardShow(top,true,NO);
  [top viewWillAppear:NO];
}

@implementation UINavigationController
-(UIViewController*)topViewController {return self.viewControllers.lastObject;}
-(void)pushViewController:(UIViewController*)next animated:(BOOL)animated {
  NSAssert(!direction && !next.parentViewController && self.window,@"Invalid push");
  leaving=self.topViewController;
  if (reduced) animated=NO;
  fprintf(stderr,"source navigation push animated %d\n",animated);
  animating=animated;
  direction=1;
  [next willMoveToParentViewController:self];
  next.parentViewController=self;
  next.window=self.window;
  self.viewControllers=[(self.viewControllers?:@[]) arrayByAddingObject:next];
  if(standard&&animated)prepareTransition(leaving,self.topViewController);
  if(standard)standardShow(self.topViewController,true,animated);
  [leaving viewWillDisappear:animated];
  [next viewWillAppear:animated];
}
-(UIViewController*)popViewControllerAnimated:(BOOL)animated {
  NSAssert(!direction && self.viewControllers.count>1,@"Invalid pop");
  if (reduced) animated=NO;
  fprintf(stderr,"source navigation pop animated %d\n",animated);
  animating=animated;
  direction=-1;
  leaving=self.topViewController;
  [leaving willMoveToParentViewController:nil];
  self.viewControllers=[self.viewControllers subarrayWithRange:NSMakeRange(0,self.viewControllers.count-1)];
  self.topViewController.window=self.window;
  if(standard&&animated)prepareTransition(leaving,self.topViewController);
  if(standard)standardShow(self.topViewController,true,animated);
  [leaving viewWillDisappear:animated];
  [self.topViewController viewWillAppear:animated];
  return leaving;
}
@end

@implementation RNSReactBaseView
-(instancetype)initWithFrame:(CGRect)frame {if((self=[super init]))[self setFrame:frame];return self;}
-(void)updateProps:(const react::Props::Shared&)props oldProps:(const react::Props::Shared&)old {_props=props;}
-(void)updateEventEmitter:(const react::EventEmitter::Shared&)emitter {_eventEmitter=emitter;}
-(void)updateLayoutMetrics:(const react::LayoutMetrics&)metrics oldLayoutMetrics:(const react::LayoutMetrics&)old { [self setFrame:metrics.frame]; }
-(void)finalizeUpdates:(RNComponentViewUpdateMask)mask {}
-(void)invalidate {}
-(void)mountChildComponentView:(UIView<RCTComponentViewProtocol>*)child index:(NSInteger)i {[self doesNotRecognizeSelector:_cmd];}
-(void)unmountChildComponentView:(UIView<RCTComponentViewProtocol>*)child index:(NSInteger)i {[self doesNotRecognizeSelector:_cmd];}
@end
namespace facebook::react {
void RNSStackScreenEventEmitter::onWillAppear(Empty)const {record(tag,@"WillAppear");}
void RNSStackScreenEventEmitter::onDidAppear(Empty)const {record(tag,@"Appear");}
void RNSStackScreenEventEmitter::onWillDisappear(Empty)const {record(tag,@"WillDisappear");}
void RNSStackScreenEventEmitter::onDidDisappear(Empty)const {record(tag,@"Disappear");}
void RNSStackScreenEventEmitter::onDismiss(Dismiss d)const {record(tag,d.isNativeDismiss?@"NativeDismiss":@"Dismiss");}
}
#ifndef STANDARD_ONLY
static RNSStackHostComponentView *host;
#endif

extern "C" void finish_stack(void){
  NSCAssert(direction,@"No pending transition");
  UIViewController *current=nav.topViewController;
  if(standard&&animating)completeTransition();
  if(standard&&direction<0)leaving.parentViewController=nil;
  [leaving viewDidDisappear:animating];
  leaving.window=nil;
  [current viewDidAppear:animating];
  if(direction>0)[current didMoveToParentViewController:nav];
  else {
    leaving.parentViewController=nil;
    [leaving didMoveToParentViewController:nil];
    if(standard)retireStandard(leaving);
    else [(RNSReactBaseView*)leaving.view invalidate];
  }
  if(standard)standardShow(current,false,animating);
  record([(RNSReactBaseView*)current.view tag],@"Settled");
  direction=0;
  leaving=nil;
}

static void createWindow(){
  events=[NSMutableArray new];
#ifdef STANDARD_ONLY
  standard=true;
#else
  const char *gamma=getenv("ARENA_GAMMA");
  standard=!gamma||strcmp(gamma,"1")!=0;
#endif
  UIWindow *window=[UIWindow new];
  window.rootViewController=[UIViewController new];
  [window makeKeyAndVisible];
  if(standard)nav=attachStandard(window);
#ifndef STANDARD_ONLY
  else {
    host=[[RNSStackHostComponentView alloc]initWithFrame:CGRectMake(0,0,393,760)];
    [window.rootViewController.view addSubview:host];
  }
#endif
  NSCAssert(nav.parentViewController==window.rootViewController && nav.window==window,@"Native stack failed to attach");
  fprintf(stderr,"source native stack %s %s\n",object_getClassName(nav),object_getClassName(window));
}
extern "C" void begin_slide(int direction);
extern "C" NSInteger mount_stack(NSArray<NSNumber*> *tags, NSDictionary *config) {
  if(!nav)createWindow();
  NSArray *previous=standard&&![nav.topViewController.view isKindOfClass:RNSReactBaseView.class]?@[]:[nav.viewControllers valueForKeyPath:@"view.tag"]?:@[];
  if(![previous isEqual:tags]){
    NSInteger delta=(NSInteger)tags.count-(NSInteger)previous.count;
    NSUInteger common=MIN(previous.count,tags.count);
    bool initialPair=standard&&!previous.count&&tags.count==2;
    NSCAssert(!direction&&(initialPair||labs(delta)==1)&&[[tags subarrayWithRange:NSMakeRange(0,common)] isEqual:[previous subarrayWithRange:NSMakeRange(0,common)]],@"Unsupported stack change");
    if(standard){
      if(initialPair)changeStandard(1,tags.firstObject.integerValue,config,false);
      changeStandard(delta,tags.lastObject.integerValue,config,true);
      NSCAssert([[nav.viewControllers valueForKeyPath:@"view.tag"] isEqual:tags],@"Controller order mismatch");
    }
 #ifndef STANDARD_ONLY
    else {
    RNSStackScreenComponentView *v=delta>0?[[RNSStackScreenComponentView alloc]initWithFrame:CGRectMake(0,0,393,760)]:(id)nav.topViewController.view;
    if(delta>0){
      v.tag=tags.lastObject.integerValue;
      auto emitter=std::make_shared<react::RNSStackScreenEventEmitter>();
      emitter->tag=v.tag;
      [v updateEventEmitter:emitter];
      [host mountChildComponentView:v index:common];
    }
    auto props=std::make_shared<react::RNSStackScreenProps>();
    props->screenKey=std::to_string(v.tag);
    props->activityMode=delta>0?1:0;
    [v updateProps:props oldProps:nullptr];
    [v finalizeUpdates:1];
    if(delta<0)[host unmountChildComponentView:v index:common];
    [(id<RCTMountingTransactionObserving>)host mountingTransactionDidMount:react::MountingTransaction{} withSurfaceTelemetry:react::SurfaceTelemetry{}];
    NSCAssert(nav.topViewController.view && [(RNSReactBaseView*)nav.topViewController.view tag]==tags.lastObject.integerValue,@"Screen operation not applied");
    fprintf(stderr,"source native mount %s %s %s %ld depth %lu\n",object_getClassName(host),object_getClassName(v),object_getClassName(v.controller),v.tag,tags.count);
    }
#endif
    NSCAssert([(RNSReactBaseView*)nav.topViewController.view tag]==tags.lastObject.integerValue,@"Top differs from commit");
    if(!previous.count)finish_stack();
    else if(reduced) {
#ifdef STANDARD_ONLY
      unmount_picker();
      unmount_toggle();
#endif
      awaitingCommit = true;
      fprintf(stderr,"source instant stack %d\n",direction);
      finish_stack();
    } else begin_slide(direction);
  }
  return [(RNSReactBaseView*)nav.topViewController.view tag];
}

#ifdef STANDARD_ONLY
extern "C" NSInteger previous_controller_tag(void) {
  NSArray *controllers = nav.viewControllers;
  if (controllers.count < 2) return 0;
  UIViewController *previous = controllers[controllers.count - 2];
  return [(RNSReactBaseView *)previous.view tag];
}
#endif
