#import "Transition.h"
#import <objc/runtime.h>
extern "C" CALayer *arenaLayer(void);
extern "C" id arenaDisplayLink(id,SEL);
typedef void (^Alongside)(id<UIViewControllerTransitionCoordinatorContext>);
@interface StackTransition:NSObject<UIViewControllerTransitionCoordinator,UIViewControllerTransitionCoordinatorContext>
@property(strong) UIViewController *from,*to;
@property(strong) NSMutableArray<Alongside> *animations,*completions;
@property(strong) NSMutableArray<CALayer*> *layers;
@property double epoch,duration;
@end

static StackTransition *active;
static BOOL inAnimation;
@implementation StackTransition
-(BOOL)isAnimated {return YES;}
-(BOOL)isInteractive {return NO;}
-(UIView*)containerView {return self.to.navigationController.view;}
-(id)viewForKey:(NSString*)key {
  if([key isEqual:UITransitionContextFromViewKey])return self.from.view;
  if([key isEqual:UITransitionContextToViewKey])return self.to.view;
  [self doesNotRecognizeSelector:_cmd];
  return nil;
}
-(void)animateAlongsideTransition:(Alongside)animation completion:(Alongside)completion {
  NSAssert(!self.epoch,@"Late animation registration");
  if(animation)[self.animations addObject:animation];
  if(completion)[self.completions addObject:completion];
}
@end
@implementation UIViewController(Transition)
-(id<UIViewControllerTransitionCoordinator>)transitionCoordinator {
  return (self==active.from||self==active.to||self==active.to.navigationController)?active:nil;
}
@end
@implementation UIView(Opacity)
-(CALayer*)layer {
  CALayer *layer=objc_getAssociatedObject(self,_cmd);
  if(!layer){
    layer=[CALayer layer];
    objc_setAssociatedObject(self,_cmd,layer,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
  return layer;
}
-(CGFloat)alpha {return self.layer.opacity;}
-(void)setAlpha:(CGFloat)value {
  CALayer *layer=self.layer;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  if(inAnimation){
    NSAssert(layer.opacity==0&&value==1,@"Expected unit transition");
    [arenaLayer() addSublayer:layer];
    [active.layers addObject:layer];
    CABasicAnimation *fade=[CABasicAnimation animationWithKeyPath:@"opacity"];
    fade.fromValue=@(layer.opacity);
    fade.toValue=@(value);
    fade.duration=active.duration;
    fade.beginTime=[layer convertTime:active.epoch fromLayer:nil];
    // Cubic smoothstep, matching the previous slide's timing function.
    fade.timingFunction=[CAMediaTimingFunction functionWithControlPoints:1.f/3 :0 :2.f/3 :1];
    [layer addAnimation:fade forKey:@"opacity"];
  }
  layer.opacity=value;
  [CATransaction commit];
}
@end
@implementation MobileDisplayLink
+(id)displayLinkWithTarget:(id)target selector:(SEL)selector {
  return arenaDisplayLink(target,selector);
}
@end

void prepareTransition(UIViewController *from,UIViewController *to){
  NSCAssert(!active&&from&&to,@"Invalid transition participants");
  active=[StackTransition new];
  active.from=from;
  active.to=to;
  active.animations=[NSMutableArray new];
  active.completions=[NSMutableArray new];
  active.layers=[NSMutableArray new];
}
void startTransitionClock(double epoch,double duration){
  if(!active)return; // gamma does not register animation blocks
  active.epoch=epoch;
  active.duration=duration;
  inAnimation=YES;
  for(Alongside animation in active.animations)animation(active);
  inAnimation=NO;
  // Publish both animations before the first synchronous paint can read the model opacity.
  [CATransaction flush];
  NSCAssert(active.layers.count==2,@"Both native controllers must install their progress view");
}
double transitionPosition(void){
  if(!active)return -1;
  CALayer *layer=active.layers.firstObject.presentationLayer;
  return layer?layer.opacity:0;
}
void completeTransition(void){
  StackTransition *finished=active;
  active=nil;
  for(Alongside completion in finished.completions)completion(finished);
  for(CALayer *layer in finished.layers){
    [layer removeAllAnimations];
    [layer removeFromSuperlayer];
  }
}
