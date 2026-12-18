// Only the prior navigation item and default leading item policy are implemented.
@interface UINavigationBar : NSObject
@property(nonatomic,strong) NSNumber *backItem;
@end
@implementation UINavigationBar
@end

@interface ProbeBackButton : NSButton
@end
@implementation ProbeBackButton
- (NSRect)accessibilityFrame {
  return [self.window convertRectToScreen:[self convertRect:self.bounds toView:nil]];
}
- (BOOL)accessibilityPerformPress {
  if (!self.enabled || direction) return NO;
  return [self sendAction:self.action to:self.target];
}
@end

@interface ProbeHeader : NSObject
@property BOOL hideBackButton, backButtonInCustomView, hasSubviewLeft;
@property BOOL pending;
@end
static ProbeHeader *header;
static NSButton *backControl;
extern NSInteger previous_controller_tag(void);

@implementation ProbeHeader
#include "../.local/navigation/Back.inc"
- (void)pop:(NSButton *)sender {
  if (direction || self.pending || sender != backControl || !previous_controller_tag()) return;
  self.pending = YES;
  sender.enabled = NO;
  fprintf(stderr,"source header Back target %ld\n",(long)previous_controller_tag());
  wake();
}
@end

static void updateHeader(NSDictionary *spec) {
  if (!header) header = [ProbeHeader new];
  UINavigationBar *bar = [UINavigationBar new];
  NSInteger tag = previous_controller_tag();
  if (tag) bar.backItem = @(tag);
  NSCAssert([spec[@"backMode"] isEqual:@"minimal"],@"Unsupported back display mode");
  BOOL visible = [header shouldBackButtonBeVisibleInNavigationBar:bar];
  fprintf(stderr,"source header policy %ld visible %d\n",(long)tag,visible);
  if (visible == (backControl != nil)) return;
  if (!visible) {
    [backControl removeFromSuperview];
    backControl = nil;
    return;
  }
  NSImage *icon = [NSImage imageWithSystemSymbolName:@"chevron.backward" accessibilityDescription:@"Back"];
  NSCAssert(icon,@"No native Back symbol");
  backControl = [ProbeBackButton buttonWithImage:icon target:header action:@selector(pop:)];
  backControl.bordered = NO;
  backControl.frame = NSMakeRect(8,0,44,44);
  backControl.symbolConfiguration = [NSImageSymbolConfiguration configurationWithPointSize:20 weight:NSFontWeightSemibold];
  [backControl setAccessibilityElement:YES];
  [backControl setAccessibilityRole:NSAccessibilityButtonRole];
  [backControl setAccessibilityLabel:@"Back"];
  [surface addSubview:backControl];
}
bool take_header_back(void) {
  if (!header.pending) return false;
  header.pending = NO;
  return true;
}
bool header_hit(double x,double y) {
  return backControl && !direction && backControl.enabled && NSPointInRect(NSMakePoint(x,y),backControl.frame);
}

bool header_bounds(bool dark, double *center) {
  if (!backControl || backControl.superview != surface) return false;
  backControl.appearance = [NSAppearance appearanceNamed:dark ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
  backControl.contentTintColor = dark ? NSColor.whiteColor : NSColor.blackColor;
  center[0] = NSMidX(backControl.frame);
  center[1] = NSMidY(backControl.frame);
  return true;
}
