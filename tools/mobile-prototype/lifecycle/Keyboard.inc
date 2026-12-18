#import "RCTKeyboardObserver.h"
@interface RCTKeyboardObserver(Observed)
-(void)startObserving;
@end
@implementation PrototypeViewport
-(PrototypeViewport*)screen{return self;}
-(PrototypeViewport*)coordinateSpace{return self;}
-(CGRect)convertRect:(CGRect)rect fromCoordinateSpace:(PrototypeViewport*)space {
  NSAssert(self==space,@"Only full viewport coordinates supported");
  return rect;
}
@end
PrototypeViewport *RCTKeyWindow(void){
  static PrototypeViewport *viewport=[PrototypeViewport new];
  return viewport;
}
// Keep CGRectValue local to replay input, without modifying NSValue.
@interface ReplayFrame:NSObject
@property CGRect CGRectValue;
@end
@implementation ReplayFrame
@end
static ReplayFrame *keyboardFrame(bool shown) {
  ReplayFrame *value=[ReplayFrame new];
  CGFloat height=shown?300:0;
  value.CGRectValue=CGRectMake(0,760-height,393,height);
  return value;
}
static NSMutableArray *notifications;
extern "C" const char *keyboard_transition(bool shown){
  static RCTKeyboardObserver *observer;
  if(!observer){
    observer=[RCTKeyboardObserver new];
    observer.callableJSModules=RCTKeyWindow();
    [observer startObserving];
  }
  notifications=[NSMutableArray new];
  NSDictionary *info=@{UIKeyboardFrameBeginUserInfoKey:keyboardFrame(!shown),
    UIKeyboardFrameEndUserInfoKey:keyboardFrame(shown),
    UIKeyboardAnimationDurationUserInfoKey:@0.25,
    UIKeyboardAnimationCurveUserInfoKey:@7,UIKeyboardIsLocalUserInfoKey:@1};
  for(NSString *name in @[UIKeyboardWillChangeFrameNotification,
    shown?UIKeyboardWillShowNotification:UIKeyboardWillHideNotification,
    UIKeyboardDidChangeFrameNotification,
    shown?UIKeyboardDidShowNotification:UIKeyboardDidHideNotification]){
    [[NSNotificationCenter defaultCenter] postNotificationName:name object:nil userInfo:info];
  }
  NSCAssert(notifications.count==4,@"Missing or duplicate keyboard events");
  static NSString *message;
  message=[[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:notifications options:0 error:nil] encoding:NSUTF8StringEncoding];
  return message.UTF8String;
}
