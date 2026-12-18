// Included in layout.mm. Objects and frames belong to the last mounted Yoga tree.
#include <react/renderer/components/view/accessibilityPropsConversions.h>

@interface ProbeElement : NSAccessibilityElement
@property(nonatomic) NSInteger slot;
@property(nonatomic) int escapeTag;
@property(nonatomic) BOOL pressed;
@end
@implementation ProbeElement
- (BOOL)accessibilityPerformPress {
  if (self.slot < 0 || !self.isAccessibilityEnabled || self.pressed) return NO;
  self.pressed = YES;
  return YES;
}
@end

static NSMutableArray<ProbeElement *> *elements;
static NSMutableArray<NSDictionary *> *semantics;

static void appendLabels(NSDictionary *node, NSMutableArray *labels) {
  if ([node[@"hidden"] boolValue] || [node[@"axHidden"] boolValue]) return;
  NSString *text = node[@"axLabel"] ?: node[@"text"];
  if (text.length) [labels addObject:text];
  else for (NSDictionary *child in node[@"children"]) appendLabels(child,labels);
}

static void mountElement(NSDictionary *node, NSRect rect, int escapeTag) {
  using namespace facebook::react;
  BOOL input=[node[@"editable"] boolValue];
  if ((!input && ![node[@"type"] isEqual:@"Button"]) ||
      (node[@"accessible"] && ![node[@"accessible"] boolValue]) ||
      NSIsEmptyRect(rect)) return;
  AccessibilityTraits traits=AccessibilityTraits::None;
  NSString *role=node[@"axRole"];
  if (role.length) fromString(role.UTF8String,traits);
  AccessibilityState state;
  state.selected=[node[@"axState"][@"selected"] boolValue];
  state.disabled=[node[@"disabled"] boolValue] || [node[@"axState"][@"disabled"] boolValue];

  NSMutableArray *labels=[NSMutableArray new];
  appendLabels(node,labels);
  NSString *label=[labels componentsJoinedByString:@" "];
  NSString *origin=node[@"axLabel"] ? @"explicit" : label.length ? @"descendants" : @"none";
  if (!label.length && input && node[@"placeholder"]) {
    label=node[@"placeholder"];
    origin=@"placeholder";
  }
  ProbeElement *item=[ProbeElement new];
  item.accessibilityIdentifier=node[@"identifier"] ?: @"";
  item.accessibilityLabel=label;
  item.accessibilityEnabled=!state.disabled;
  item.accessibilitySelected=state.selected;
  item.accessibilityRole=input ? NSAccessibilityTextFieldRole :
    traits==AccessibilityTraits::Button ? NSAccessibilityButtonRole : NSAccessibilityGroupRole;
  item.escapeTag=escapeTag;
  item.slot=[node[@"axPressable"] boolValue] && node[@"action"] ? [node[@"action"] integerValue] : -1;
  [elements addObject:item];
  [semantics addObject:@{@"id":item.accessibilityIdentifier,@"label":item.accessibilityLabel,
    @"nameSource":origin,@"role":item.accessibilityRole,@"selected":@(item.isAccessibilitySelected),
    @"enabled":@(item.isAccessibilityEnabled),@"press":@(item.slot>=0 && item.isAccessibilityEnabled),
    @"escape":@(item.escapeTag>0 && item.isAccessibilityEnabled),@"bounds":@[@(rect.origin.x),@(rect.origin.y),@(rect.size.width),@(rect.size.height)]}];
}

extern "C" const char *accessibility_tree(void) {
  static NSData *encoded;
  NSMutableData *data=[[NSJSONSerialization dataWithJSONObject:semantics options:0 error:nil] mutableCopy];
  [data appendBytes:"" length:1];
  encoded=data;
  return (const char *)encoded.bytes;
}
extern "C" int accessibility_press(int index) {
  if(index<0 || (NSUInteger)index>=elements.count) return -1;
  ProbeElement *item=elements[index];
  if(![item accessibilityPerformPress])return -1;
  fprintf(stderr,"source accessibilityPerformPress %s\n",item.accessibilityIdentifier.UTF8String);
  return (int)item.slot;
}

extern "C" bool emit_escape(int tag);
extern "C" int accessibility_escape(int index) {
  if(index<0 || (NSUInteger)index>=elements.count) return -1;
  ProbeElement *item=elements[index];
  if(!item.isAccessibilityEnabled || !emit_escape(item.escapeTag))return -1;
  return item.escapeTag;
}
