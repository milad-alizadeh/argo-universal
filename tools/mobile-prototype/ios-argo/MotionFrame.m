#import <dlfcn.h>

// Separate, opt-in sampling pass. Read the presentation tree, never reposition
// the app's model layers. Defer all disk and GPU work until after the gesture.
static NSArray<NSData *> *motionFrame(UIWindowScene *scene) {
  NSData *(*encode)(CALayer *, NSDictionary *) = dlsym(RTLD_DEFAULT,"CAEncodeLayerTreeWithInfo");
  if (!encode || !scene) return nil;
  NSMutableArray *archives = [NSMutableArray new];
  // phone_bars flushes CATransaction. Calling it before encoding the
  // moving page can advance the presentation tree past the sampled tick.
  NSArray *windows = phone_windows();
  for (UIWindow *window in windows) {
    CALayer *shown = window.layer.presentationLayer;
    if (!shown) return nil;
    NSData *archive = encode(shown,nil);
    if (!archive.length) return nil;
    [archives addObject:archive];
  }
  CALayer *overlay = phone_bars(scene).layer.presentationLayer;
  NSData *bars = overlay ? encode(overlay,nil) : nil;
  if (!bars.length) return nil;
  [archives addObject:bars];
  return archives;
}
