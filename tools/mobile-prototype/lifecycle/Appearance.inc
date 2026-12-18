#import "RCTAppearance.h"
@interface RCTAppearance(Style)
-(void)setColorScheme:(NSString *)style;
-(NSString *)getColorScheme;
@end
@implementation ProbeTraits
+(instancetype)currentTraitCollection{return RCTKeyWindow().traitCollection;}
@end
@implementation ProbeStyleConvert
+(UIUserInterfaceStyle)UIUserInterfaceStyle:(NSString *)style {
  if([style isEqual:@"dark"])return UIUserInterfaceStyleDark;
  if([style isEqual:@"light"])return UIUserInterfaceStyleLight;
  NSAssert([style isEqual:@"unspecified"],@"Unsupported user interface style");
  return UIUserInterfaceStyleUnspecified;
}
@end
@implementation PrototypeSceneState(Windows)
-(NSArray *)windows{return @[RCTKeyWindow()];}
-(NSArray *)connectedScenes{return @[self];}
@end
static UIUserInterfaceStyle overrideStyle;
static UIUserInterfaceStyle systemStyle=UIUserInterfaceStyleLight;
static int pendingAppearance=-1;
extern "C" int take_appearance_event(){
  int event=pendingAppearance;
  pendingAppearance=-1;
  return event;
}
extern "C" void system_appearance(bool dark){
  systemStyle=dark ? UIUserInterfaceStyleDark : UIUserInterfaceStyleLight;
  PrototypeViewport *window=RCTKeyWindow();
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTUserInterfaceStyleDidChangeNotification
    object:window userInfo:@{RCTUserInterfaceStyleDidChangeNotificationTraitCollectionKey:window.traitCollection}];
}
@implementation PrototypeViewport(Style)
-(ProbeTraits *)traitCollection {
  ProbeTraits *result=[ProbeTraits new];
  result.userInterfaceStyle=overrideStyle ?: systemStyle;
  return result;
}
-(UIUserInterfaceStyle)overrideUserInterfaceStyle{return overrideStyle;}
-(void)setOverrideUserInterfaceStyle:(UIUserInterfaceStyle)value {
  overrideStyle=value;
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTUserInterfaceStyleDidChangeNotification
    object:self userInfo:@{RCTUserInterfaceStyleDidChangeNotificationTraitCollectionKey:self.traitCollection}];
}
@end
@implementation RCTEventEmitter(Invalidation)
-(void)invalidate{self.callableJSModules=nil;}
@end
extern "C" int appearance_mode(int choice){
  static RCTAppearance *module=[RCTAppearance new];
  if(choice<0 || choice>3 || !RCTSharedApplication())return -1;
  if(choice!=3)[module setColorScheme:@[@"unspecified",@"light",@"dark"][choice]];
  NSString *actual=[module getColorScheme];
  if([actual isEqual:@"dark"])return 1;
  return [actual isEqual:@"light"]?0:-1;
}
