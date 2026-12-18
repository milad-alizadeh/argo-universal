#include "Keyboard.inc"
#ifdef PROBE_STYLE
#include "Appearance.inc"
#endif
#import "RCTAppState.h"
@interface RCTAppState(Observed)
-(void)initialize;
-(void)startObserving;
-(JS::NativeAppState::Constants)getConstants;
-(void)getCurrentAppState:(RCTResponseSenderBlock)callback error:(RCTResponseSenderBlock)error;
@end
@implementation PrototypeSceneState
@end
static PrototypeSceneState *scene;
static RCTAppState *module;
static NSMutableArray<NSString*> *changes;
static int warnings;
PrototypeSceneState *RCTSharedApplication(void){return scene;}
@implementation RCTEventEmitter
-(void)sendEventWithName:(NSString*)name body:(NSDictionary*)body {
  if ([name isEqual:@"appearanceChanged"]) {
#ifdef PROBE_STYLE
    NSAssert(pendingAppearance==-1,@"Undelivered appearance event");
    pendingAppearance=[body[@"colorScheme"] isEqual:@"dark"]?1:0;
#endif
    fprintf(stderr,"source RCTAppearance appearanceChanged %s\n",[body[@"colorScheme"] UTF8String]);
    return;
  }
  if ([self isKindOfClass:RCTKeyboardObserver.class]) {
    NSAssert([NSThread isMainThread],@"Keyboard event off main thread");
    [notifications addObject:@[name,body]];
    return;
  }
  if ([name isEqual:@"memoryWarning"] && [NSThread isMainThread]) {
    ++warnings;
    fprintf(stderr,"source RCTAppState memoryWarning %d\n",warnings);
    return;
  }
  NSAssert([name isEqual:@"appStateDidChange"]&&[NSThread isMainThread],@"Unsupported lifecycle event");
  [changes addObject:body[@"app_state"]];
  fprintf(stderr,"source RCTAppState %s\n",changes.lastObject.UTF8String);
}
@end
extern "C" const char *init_state(void){
  scene=[PrototypeSceneState new];
  changes=[NSMutableArray new];
  module=[RCTAppState new];
  [module initialize];
  [module startObserving];
  return [module getConstants].initialAppState.UTF8String;
}
extern "C" int inject_memory_warning(void){
  int before=warnings;
  [[NSNotificationCenter defaultCenter] postNotificationName:UIApplicationDidReceiveMemoryWarningNotification object:scene];
  return warnings==before+1 ? warnings : 0;
}
static void transition(NSInteger state,NSString *name){
  scene.applicationState=state;
  [[NSNotificationCenter defaultCenter] postNotificationName:name object:scene];
}
extern "C" int scene_change(bool visible,bool before){
  if(before){
    [changes removeAllObjects];
    if(visible)transition(UIApplicationStateBackground,UIApplicationWillEnterForegroundNotification);
    else transition(UIApplicationStateInactive,UIApplicationWillResignActiveNotification);
    return 0;
  }
  if(visible)transition(UIApplicationStateActive,UIApplicationDidBecomeActiveNotification);
  else transition(UIApplicationStateBackground,UIApplicationDidEnterBackgroundNotification);
  [module getCurrentAppState:^(NSArray *values){
    NSCAssert([changes.lastObject isEqual:values.firstObject[@"app_state"]],@"State readback mismatch");
  } error:nil];
  return (int)changes.count;
}
extern "C" const char *scene_event(int i){return changes[i].UTF8String;}
