#pragma once
#import "Controllers.h"
#import "React/RCTAssert.h"
#include <memory>
#include <vector>
#include <string>
namespace facebook::react {
struct Props {using Shared=std::shared_ptr<const Props>;};
struct LayoutMetrics {CGRect frame;};
struct EventEmitter {virtual ~EventEmitter()=default;using Shared=std::shared_ptr<const EventEmitter>;};
struct RNSStackScreenProps:Props { int activityMode=0; std::string screenKey; };
struct RNSStackScreenEventEmitter:EventEmitter {
  NSInteger tag;
  struct Empty {};
  struct Dismiss {bool isNativeDismiss;};
  void onWillAppear(Empty)const;
  void onDidAppear(Empty)const;
  void onWillDisappear(Empty)const;
  void onDidDisappear(Empty)const;
  void onDismiss(Dismiss)const;
};
using Tag=int;
struct ShadowViewMutation {
 enum Type {Insert,Remove,Delete} type;
 Tag parentTag;
 struct {Tag tag;} oldChildShadowView;
};
struct MountingTransaction {
 std::vector<ShadowViewMutation> mutations;
 const auto& getMutations()const{return mutations;}
};
struct SurfaceTelemetry {};
struct RNSStackScreenComponentDescriptor {};
struct RNSStackHostComponentDescriptor {};
struct ComponentDescriptorProvider {};
template<class T> ComponentDescriptorProvider concreteComponentDescriptorProvider(){abort();}
}
namespace rnscreens::conversion {
template<class T> T convert(int mode){
  if(mode!=0&&mode!=1)abort();
  return static_cast<T>(mode);
}
}
typedef NSUInteger RNComponentViewUpdateMask;
@protocol RCTComponentViewProtocol <NSObject>
-(void)mountChildComponentView:(UIView<RCTComponentViewProtocol>*)child index:(NSInteger)index;
-(void)unmountChildComponentView:(UIView<RCTComponentViewProtocol>*)child index:(NSInteger)index;
@end
@protocol RCTMountingTransactionObserving <NSObject>
@optional
-(void)mountingTransactionDidMount:(const facebook::react::MountingTransaction&)transaction withSurfaceTelemetry:(const facebook::react::SurfaceTelemetry&)telemetry;
@end
@interface RNSReactBaseView:UIView<RCTComponentViewProtocol>{
 @protected facebook::react::Props::Shared _props; facebook::react::EventEmitter::Shared _eventEmitter;
}
@property NSInteger tag;
-(instancetype)initWithFrame:(CGRect)frame;
-(void)updateLayoutMetrics:(const facebook::react::LayoutMetrics&)metrics oldLayoutMetrics:(const facebook::react::LayoutMetrics&)old;
-(void)updateProps:(const facebook::react::Props::Shared&)props oldProps:(const facebook::react::Props::Shared&)old;
-(void)updateEventEmitter:(const facebook::react::EventEmitter::Shared&)emitter;
-(void)finalizeUpdates:(RNComponentViewUpdateMask)mask;
-(void)invalidate;
@end
static inline NSString *RCTNSStringFromStringNilIfEmpty(const std::string& value){
 return value.empty()?nil:[NSString stringWithUTF8String:value.c_str()];
}
#define RCTLogWarn(...) NSCAssert(NO,__VA_ARGS__)
