// Record which gesture and animation boundaries UIKit itself reaches.
static void watchSwitchMethods(Class cls) {
  unsigned count = 0;
  Method *methods = class_copyMethodList(cls,&count);
  for (unsigned i=0; i<count; i++) {
    Method m = methods[i];
    SEL selector = method_getName(m);
    NSString *name = NSStringFromSelector(selector);
    if (![name.lowercaseString containsString:@"gesture"] &&
        ![name.lowercaseString containsString:@"press"] &&
        ![name.lowercaseString containsString:@"pan"] &&
        ![name.lowercaseString containsString:@"tap"] &&
        ![name.lowercaseString containsString:@"complete"]) continue;
    if (*method_getTypeEncoding(m)!='v' || method_getNumberOfArguments(m)!=3) continue;
    char arg[8];
    method_getArgumentType(m,2,arg,sizeof(arg));
    if (*arg!='@') continue;
    void (*original)(id,SEL,id) = (void *)method_getImplementation(m);
    method_setImplementation(m,imp_implementationWithBlock(^(id self, id sender) {
      if (trace.clock) {
        NSInteger state = [sender isKindOfClass:UIGestureRecognizer.class] ? [(UIGestureRecognizer *)sender state] : -1;
        [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000),@"handler",name,@(state)]];
      }
      original(self,selector,sender);
    }));
  }
  free(methods);
}

static void observeSwitchCompletion(void) {
  Class cls = NSClassFromString(@"UISwitchModernVisualElement");
  SEL stopped = @selector(animationDidStop:finished:);
  Method m = class_getInstanceMethod(cls,stopped);
  if (m && m != class_getInstanceMethod(class_getSuperclass(cls),stopped)) {
    void (*original)(id,SEL,CAAnimation *,BOOL) = (void *)method_getImplementation(m);
    method_setImplementation(m,imp_implementationWithBlock(^(id owner, CAAnimation *animation, BOOL finished) {
      if (trace.clock)
        [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000),@"completion",@(finished),@(animation.duration)]];
      original(owner,stopped,animation,finished);
    }));
  }
  SEL set = @selector(setOn:animated:);
  m = class_getInstanceMethod(UISwitch.class,set);
  void (*prior)(id,SEL,BOOL,BOOL) = (void *)method_getImplementation(m);
  method_setImplementation(m,imp_implementationWithBlock(^(UISwitch *control,BOOL on,BOOL animated) {
    if (trace.clock) [trace.rows addObject:@[@((CACurrentMediaTime()-trace.start)*1000),@"setOn",@(on),@(animated)]];
    prior(control,set,on,animated);
  }));
}
