#pragma once
#import <Foundation/Foundation.h>
#include <memory>
// Only the AppState boundary. Unused TurboModule construction is unsupported.
#define RCT_EXPORT_MODULE()
#define RCT_EXPORT_METHOD(method) -(void)method
typedef void (^RCTResponseSenderBlock)(NSArray *);
enum {UIApplicationStateActive,UIApplicationStateInactive,UIApplicationStateBackground};
#define APP_EVENT(name) static NSString *const name=@#name
APP_EVENT(UIApplicationDidBecomeActiveNotification);
APP_EVENT(UIApplicationDidEnterBackgroundNotification);
APP_EVENT(UIApplicationDidFinishLaunchingNotification);
APP_EVENT(UIApplicationWillResignActiveNotification);
APP_EVENT(UIApplicationWillEnterForegroundNotification);
APP_EVENT(UIApplicationDidReceiveMemoryWarningNotification);
@interface PrototypeSceneState:NSObject
@property NSInteger applicationState;
@end
PrototypeSceneState *RCTSharedApplication(void);
static inline BOOL RCTRunningInAppExtension(void){return NO;}
@protocol RCTInitializing
-(void)initialize;
@end
@protocol NativeAppStateSpec
@end
@interface RCTEventEmitter:NSObject
@property(nonatomic,strong) id callableJSModules;
-(void)sendEventWithName:(NSString*)name body:(NSDictionary*)body;
@end
namespace JS::NativeAppState {struct Constants {NSString *initialAppState;};}
namespace facebook::react {
template<class T>using ModuleConstants=T;
template<class T>T typedConstants(T value){return value;}
struct TurboModule {};
struct ObjCTurboModule {struct InitParams {};};
struct NativeAppStateSpecJSI:TurboModule {
 explicit NativeAppStateSpecJSI(const ObjCTurboModule::InitParams&){abort();}
};
}

@protocol NativeKeyboardObserverSpec
@end
namespace facebook::react {
using NativeKeyboardObserverSpecJSI=NativeAppStateSpecJSI;
}
APP_EVENT(UIKeyboardWillShowNotification);
APP_EVENT(UIKeyboardDidShowNotification);
APP_EVENT(UIKeyboardWillHideNotification);
APP_EVENT(UIKeyboardDidHideNotification);
APP_EVENT(UIKeyboardWillChangeFrameNotification);
APP_EVENT(UIKeyboardDidChangeFrameNotification);
APP_EVENT(UIKeyboardFrameBeginUserInfoKey);
APP_EVENT(UIKeyboardFrameEndUserInfoKey);
APP_EVENT(UIKeyboardAnimationDurationUserInfoKey);
APP_EVENT(UIKeyboardAnimationCurveUserInfoKey);
APP_EVENT(UIKeyboardIsLocalUserInfoKey);
typedef NSInteger UIViewAnimationCurve;
enum {UIViewAnimationCurveEaseInOut,UIViewAnimationCurveEaseIn,UIViewAnimationCurveEaseOut,UIViewAnimationCurveLinear};
@interface PrototypeViewport:NSObject
@property(readonly) PrototypeViewport *screen;
@property(readonly) PrototypeViewport *coordinateSpace;
-(CGRect)convertRect:(CGRect)rect fromCoordinateSpace:(PrototypeViewport*)space;
@end
typedef PrototypeViewport UIWindow;
PrototypeViewport *RCTKeyWindow(void);
@interface NSValue(PrototypeFrame)
-(CGRect)CGRectValue;
@end
