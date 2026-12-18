#import <ScreenCaptureKit/ScreenCaptureKit.h>

// No screen or application fallback. Only accept the window this process owns.
int capture_compositor(void) {
  @autoreleasepool {
    NSDictionary *session = CFBridgingRelease(CGSessionCopyCurrentDictionary());
    if ([session[@"CGSSessionScreenIsLocked"] boolValue]) return 7;
    if (!window.visible || !window.windowNumber) return 1;
    [window.contentView layoutSubtreeIfNeeded];
    [window displayIfNeeded];
    [CATransaction flush];
    CGWindowID target = (CGWindowID)window.windowNumber;
    __block int result = -1;
    __block NSData *png;
    [SCShareableContent getCurrentProcessShareableContentWithCompletionHandler:
        ^(SCShareableContent *content, NSError *error) {
      SCWindow *own = nil;
      for (SCWindow *candidate in content.windows) {
        if (candidate.windowID == target) { own = candidate; break; }
      }
      if (error || !own) {
        dispatch_async(dispatch_get_main_queue(), ^{
          fprintf(stderr,"source compositor lookup %ld windows %lu\n",(long)error.code,(unsigned long)content.windows.count);
          result = error ? 2 : 3;
        });
        return;
      }
      SCContentFilter *filter = [[SCContentFilter alloc] initWithDesktopIndependentWindow:own];
      SCStreamConfiguration *config = [SCStreamConfiguration new];
      config.showsCursor = NO;
      config.ignoreShadowsSingleWindow = YES;
      config.width = lround(own.frame.size.width * filter.pointPixelScale);
      config.height = lround(own.frame.size.height * filter.pointPixelScale);
      [SCScreenshotManager captureImageWithFilter:filter configuration:config
          completionHandler:^(CGImageRef image,NSError *failure) {
        NSData *data = nil;
        if (image && !failure) {
          NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:image];
          data = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        }
        dispatch_async(dispatch_get_main_queue(), ^{
          fprintf(stderr,"source compositor capture %ld %zu %zu scale %.2f key %d\n",
              (long)failure.code,config.width,config.height,filter.pointPixelScale,window.keyWindow);
          png = data;
          result = data ? 0 : (failure.code ? (int)failure.code : 4);
        });
      }];
    }];
    NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:3];
    while (result < 0 && deadline.timeIntervalSinceNow > 0)
      [[NSRunLoop currentRunLoop] runMode:NSDefaultRunLoopMode beforeDate:deadline];
    if (result != 0) return result;
    if (!window.visible || (CGWindowID)window.windowNumber != target) return 5;
    return [png writeToFile:@".local/compositor.png" atomically:YES] ? 0 : 6;
  }
}
