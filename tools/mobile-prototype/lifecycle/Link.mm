#include "Spec.h"
typedef PrototypeSceneState UIApplication;
typedef NSString *UIApplicationOpenURLOptionsKey;
typedef void (^RCTPromiseResolveBlock)(id);
typedef void (^RCTPromiseRejectBlock)(NSString*,NSString*,NSError*);
@protocol UIUserActivityRestoring
@end
@protocol NativeLinkingManagerSpec
@end
@class UIScene;
@interface UIOpenURLContext:NSObject
@property(readonly) NSURL *URL;
@end
@interface PrototypeSceneState(ExternalURLs)
-(void)openURL:(NSURL*)url options:(NSDictionary*)options completionHandler:(void(^)(BOOL))callback;
-(BOOL)canOpenURL:(NSURL*)url;
@end
@interface ProbeLaunchOptions:NSObject
@property(nonatomic,copy) NSDictionary *launchOptions;
@end
@interface RCTEventEmitter(Launch)
@property(readonly) ProbeLaunchOptions *bridge;
@end
@interface ProbeLinkConvert:NSObject
+(NSURL*)NSURL:(NSString*)string;
@end
typedef ProbeLinkConvert RCTConvert;
@implementation ProbeLinkConvert
+(NSURL*)NSURL:(NSString*)string {abort();}
@end
APP_EVENT(UIApplicationLaunchOptionsURLKey);
APP_EVENT(UIApplicationLaunchOptionsUserActivityDictionaryKey);
APP_EVENT(UIApplicationLaunchOptionsUserActivityTypeKey);
APP_EVENT(UIApplicationOpenSettingsURLString);
APP_EVENT(RCTErrorUnspecified);
static BOOL RCTIsSceneDelegateApp(){return NO;}
static id RCTNullIfNil(id value){return value?:NSNull.null;}
namespace facebook::react {using NativeLinkingManagerSpecJSI=NativeAppStateSpecJSI;}
#include "RCTLinkingManager.mm"

@implementation ProbeLaunchOptions
@end
@interface ProbeIncomingLink:RCTLinkingManager
@property(nonatomic,strong) ProbeLaunchOptions *options;
@property(nonatomic,copy) NSString *received;
@end
@implementation ProbeIncomingLink
-(ProbeLaunchOptions*)bridge {return self.options;}
-(void)sendEventWithName:(NSString*)name body:(NSDictionary*)body {
  NSAssert([name isEqual:@"url"]&&!self.received,@"Expected one URL event");
  self.received=body[@"url"];
}
@end
static ProbeIncomingLink *incoming(void){
  static ProbeIncomingLink *manager;
  if(!manager){
    manager=[ProbeIncomingLink new];
    [manager startObserving];
  }
  return manager;
}
extern "C" const char *initial_composer_url(bool requested){
  ProbeIncomingLink *manager=incoming();
  manager.options=[ProbeLaunchOptions new];
  NSString *address=@"argo:///settings/composer";
  manager.options.launchOptions=requested?@{UIApplicationLaunchOptionsURLKey:[NSURL URLWithString:address]}:@{};
  __block id result=nil;
  [manager getInitialURL:^(id value){result=value;} reject:^(NSString*,NSString*,NSError*){abort();}];
  if(![result isEqual:(requested?(id)address:(id)NSNull.null)])return nullptr;
  fprintf(stderr,"source RCTLinkingManager initial %s\n",requested?address.UTF8String:"null");
  return requested?address.UTF8String:"";
}
extern "C" const char *deliver_composer_url(void){
  ProbeIncomingLink *manager=incoming();
  NSString *address=@"argo:///settings/composer";
  manager.received=nil;
  BOOL accepted=[RCTLinkingManager application:RCTSharedApplication()
      openURL:[NSURL URLWithString:address] options:@{}];
  if(!accepted||![manager.received isEqual:address])return nullptr;
  fprintf(stderr,"source RCTLinkingManager url %s\n",manager.received.UTF8String);
  return manager.received.UTF8String;
}
