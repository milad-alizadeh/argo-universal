// Query the mounted UIKit controls only. Input always goes back through HID.
static BOOL offers(UIMenu *menu, NSString *title) {
  for (UIMenuElement *item in menu.children) {
    if ([item.title isEqual:title]) return YES;
    if ([item isKindOfClass:UIMenu.class] && offers((UIMenu *)item,title)) return YES;
  }
  return NO;
}

static void findChoice(UIView *view, NSDictionary *order, NSMutableArray *matches) {
  if (view.hidden || view.alpha < .01) return;
  UIView *target = nil;
  NSString *title = nil;
  if (order[@"button"] && [view isKindOfClass:UIButton.class]) {
    UIButton *button = (UIButton *)view;
    if (button.enabled && offers(button.menu,order[@"button"])) {
      target = button;
      title = button.titleLabel.text;
    }
  } else if (order[@"choice"] && [view isKindOfClass:UILabel.class] &&
             [((UILabel *)view).text isEqual:order[@"choice"]]) {
    target = view;
    while (target && ![target isKindOfClass:UICollectionViewCell.class]) target = target.superview;
    title = order[@"choice"];
  }
  if (target && title.length) {
    CGPoint point = [target convertPoint:CGPointMake(CGRectGetMidX(target.bounds), CGRectGetMidY(target.bounds))
                                 toView:nil];
    UIView *hit = [target.window hitTest:point withEvent:nil];
    if ([hit isDescendantOfView:target] && CGRectContainsPoint(target.window.bounds,point))
      [matches addObject:@{@"title":title,@"xy":@[@(point.x),@(point.y)]}];
  }
  for (UIView *child in view.subviews) findChoice(child,order,matches);
}

static NSDictionary *menuQuery(NSDictionary *order) {
  NSMutableArray *matches = [NSMutableArray new];
  for (UIWindow *window in phone_windows()) findChoice(window,order,matches);
  return @{@"matches":matches};
}

// A context menu hands content to a temporary morphing hierarchy. Its
// match animations have infinite duration even though the hierarchy is
// transient. Wait for UIKit to retire it before exporting an endpoint.
static BOOL matchingGeometry(CALayer *layer) {
  // The glass background's CASDFElementLayer retains match-bounds even
  // when settled. Only the transient content carrier hides the real labels.
  if ([layer isKindOfClass:CATransformLayer.class] &&
      [layer animationForKey:@"match-position"]) return YES;
  for (CALayer *child in layer.sublayers) if (matchingGeometry(child)) return YES;
  return NO;
}
static BOOL menuTransition(void) {
  for (UIWindow *window in phone_windows())
    if (matchingGeometry(window.layer)) return YES;
  return NO;
}

// Poll at display cadence inside the main run loop. Continuous command
// dispatch on the same queue can starve UIKit's before-waiting commits.
static void menuEndpoint(void (^done)(BOOL)) {
  CFTimeInterval end = CACurrentMediaTime()+8;
  NSTimer *timer = [NSTimer timerWithTimeInterval:1./60 repeats:YES block:^(NSTimer *t) {
    BOOL moving = menuTransition();
    if (!moving || CACurrentMediaTime()>=end) {
      [t invalidate];
      done(moving);
    }
  }];
  [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes];
}
