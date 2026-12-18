#include "Spec.h"
#include <optional>
#include "MotionKeys.h"
#define RCT_EXTERN_C_BEGIN extern "C" {
#define RCT_EXTERN_C_END }
#define RCTLogError NSLog
@class UIView;
@interface ProbeAccessibilityRegistry:NSObject
-(id)moduleForName:(const char*)name;
-(void)sendDeviceEventWithName:(NSString*)name body:(id)body;
-(UIView*)viewForReactTag:(NSNumber*)tag;
@end
@protocol RCTBridgeModule
@property(nonatomic,strong) ProbeAccessibilityRegistry *moduleRegistry;
@property(nonatomic,strong) ProbeAccessibilityRegistry *viewRegistry_DEPRECATED;
@end
@protocol NativeAccessibilityManagerSpec
@end
#define RCTBridge ProbeAccessibilityBridge
#define RCTBridgeProxy ProbeAccessibilityProxy
@interface RCTBridge:NSObject
-(id)moduleForClass:(Class)cls;
@end
@interface RCTBridgeProxy:RCTBridge
@end
@implementation RCTBridge
-(id)moduleForClass:(Class)cls {abort();}
@end
@implementation RCTBridgeProxy
@end
@interface PrototypeSceneState(ContentSize)
@property(readonly) NSString *preferredContentSizeCategory;
@end
@implementation PrototypeSceneState(ContentSize)
-(NSString*)preferredContentSizeCategory{return UIContentSizeCategoryLarge;}
@end
namespace facebook::react {using NativeAccessibilityManagerSpecJSI=NativeAppStateSpecJSI;}
namespace JS::NativeAccessibilityManager {
struct SpecAnnounceForAccessibilityWithOptionsOptions {
 std::optional<bool> queue(){abort();}
 NSString *priority(){abort();}
};
}
static bool reduced,opaque;
static NSString *expectedEvent;
static int event=-1;
static BOOL UIAccessibilityIsReduceMotionEnabled(){return reduced;}
static BOOL UIAccessibilityPrefersCrossFadeTransitions(){return reduced;}
static BOOL UIAccessibilityIsBoldTextEnabled(){return NO;}
static BOOL UIAccessibilityIsGrayscaleEnabled(){return NO;}
static BOOL UIAccessibilityIsInvertColorsEnabled(){return NO;}
static BOOL UIAccessibilityDarkerSystemColorsEnabled(){return NO;}
static BOOL UIAccessibilityIsReduceTransparencyEnabled(){return opaque;}
static BOOL UIAccessibilityIsVoiceOverRunning(){return NO;}
static void UIAccessibilityPostNotification(NSString*,id){abort();}
@implementation ProbeAccessibilityRegistry
-(id)moduleForName:(const char*)name {
 if(strcmp(name,"EventDispatcher"))abort();
 return self;
}
-(UIView*)viewForReactTag:(NSNumber*)tag {abort();}
-(void)sendDeviceEventWithName:(NSString*)name body:(id)body {
 NSAssert([name isEqual:expectedEvent]&&event==-1,@"Unexpected accessibility event");
 event=[body boolValue];
 fprintf(stderr,"source RCTAccessibilityManager %s %d\n",name.UTF8String,event);
}
@end
#include "RCTAccessibilityManager.mm"
extern "C" bool prefers_fade(void){return UIAccessibilityPrefersCrossFadeTransitions();}
extern "C" int accessibility_change(bool transparency,bool value) {
 static RCTAccessibilityManager *manager;
 if(!manager){
   manager=[RCTAccessibilityManager new];
   manager.moduleRegistry=[ProbeAccessibilityRegistry new];
 }
 event=-1;
 expectedEvent=transparency?@"reduceTransparencyChanged":@"reduceMotionChanged";
 bool &setting=transparency?opaque:reduced;
 bool previous=setting;
 setting=value;
 [[NSNotificationCenter defaultCenter] postNotificationName:(transparency?UIAccessibilityReduceTransparencyStatusDidChangeNotification:UIAccessibilityReduceMotionStatusDidChangeNotification) object:nil];
 __block int state=-1;
 RCTResponseSenderBlock read=^(NSArray *args){state=[args.firstObject boolValue];};
 RCTResponseSenderBlock fail=^(NSArray*){abort();};
 if(transparency)[manager getCurrentReduceTransparencyState:read onError:fail];
 else [manager getCurrentReduceMotionState:read onError:fail];
 if(state!=value || event!=(previous==value?-1:state))return -1;
 return event<0?0:1;
}
