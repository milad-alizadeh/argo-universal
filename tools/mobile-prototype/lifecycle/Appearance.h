#pragma once
#define RCT_EXTERN extern
#define RCT_EXPORT_SYNCHRONOUS_TYPED_METHOD(type,name) -(type)name
#undef RCT_EXPORT_MODULE
#define RCT_EXPORT_MODULE(...)
@protocol RCTBridgeModule
@end
@protocol NativeAppearanceSpec
@end
namespace facebook::react {using NativeAppearanceSpecJSI=NativeAppStateSpecJSI;}
APP_EVENT(RCTUserInterfaceStyleDidChangeNotification);
APP_EVENT(RCTUserInterfaceStyleDidChangeNotificationTraitCollectionKey);
typedef NSInteger UIUserInterfaceStyle;
enum {UIUserInterfaceStyleUnspecified,UIUserInterfaceStyleLight,UIUserInterfaceStyleDark};
@interface ProbeTraits:NSObject
@property UIUserInterfaceStyle userInterfaceStyle;
+(instancetype)currentTraitCollection;
@end
typedef ProbeTraits UITraitCollection;
@interface ProbeStyleConvert:NSObject
+(UIUserInterfaceStyle)UIUserInterfaceStyle:(NSString *)style;
@end
typedef ProbeStyleConvert RCTConvert;
@interface PrototypeViewport(Style)
@property(readonly) ProbeTraits *traitCollection;
@property UIUserInterfaceStyle overrideUserInterfaceStyle;
@end
@interface PrototypeSceneState(Windows)
@property(readonly) NSArray *connectedScenes;
@property(readonly) NSArray *windows;
@end
typedef PrototypeSceneState UIWindowScene;
@interface RCTEventEmitter(Invalidation)
-(void)invalidate;
@end
