// Denial fixture for the local development client only. No call through to TCC.
#import <AVFoundation/AVFoundation.h>
#import <objc/runtime.h>

typedef void (^CameraReply)(BOOL);
static NSMutableArray<CameraReply> *pendingCamera;
static NSUInteger cameraReads, deniedReads, cameraRequests, cameraReplies, blockedStarts;
static BOOL refusedCamera;
static Method statusMethod, requestMethod, startMethod;
static IMP readFixture, requestFixture, blockCapture;

static BOOL isolatedCamera(void) {
  return statusMethod && requestMethod && startMethod &&
    method_getImplementation(statusMethod) == readFixture &&
    method_getImplementation(requestMethod) == requestFixture &&
    method_getImplementation(startMethod) == blockCapture;
}

static void refuse(CameraReply callback) {
  dispatch_async(dispatch_get_main_queue(), ^{
    @synchronized (pendingCamera) { cameraReplies++; }
    callback(NO);
  });
}

static void installCameraFixture(void) {
  pendingCamera = [NSMutableArray new];
  statusMethod = class_getClassMethod(AVCaptureDevice.class, @selector(authorizationStatusForMediaType:));
  requestMethod = class_getClassMethod(AVCaptureDevice.class, @selector(requestAccessForMediaType:completionHandler:));
  startMethod = class_getInstanceMethod(AVCaptureSession.class, @selector(startRunning));
  if (!statusMethod || !requestMethod || !startMethod) abort();
  readFixture = imp_implementationWithBlock(^AVAuthorizationStatus(id self, NSString *type) {
    @synchronized (pendingCamera) {
      if (![type isEqual:AVMediaTypeVideo]) return AVAuthorizationStatusDenied;
      cameraReads++;
      if (refusedCamera) deniedReads++;
      return refusedCamera ? AVAuthorizationStatusDenied : AVAuthorizationStatusNotDetermined;
    }
  });
  requestFixture = imp_implementationWithBlock(^(id self, NSString *type, CameraReply callback) {
    @synchronized (pendingCamera) {
      if (![type isEqual:AVMediaTypeVideo]) {
        dispatch_async(dispatch_get_main_queue(), ^{ callback(NO); });
        return;
      }
      cameraRequests++;
      if (refusedCamera) refuse(callback);
      else [pendingCamera addObject:[callback copy]];
    }
  });
  blockCapture = imp_implementationWithBlock(^(id self) {
    @synchronized (pendingCamera) { blockedStarts++; }
  });
  method_setImplementation(statusMethod, readFixture);
  method_setImplementation(requestMethod, requestFixture);
  method_setImplementation(startMethod, blockCapture);
  if (!isolatedCamera()) abort();
}

static NSDictionary *cameraCommand(NSString *action) {
  @synchronized (pendingCamera) {
    if (!isolatedCamera()) return @{@"ok":@NO};
    if ([action isEqual:@"deny"] && pendingCamera.count) {
      refusedCamera = YES;
      for (CameraReply callback in pendingCamera) refuse(callback);
      [pendingCamera removeAllObjects];
    } else if (![action isEqual:@"status"]) return @{@"ok":@NO};
    return @{@"ok":@YES, @"reads":@(cameraReads), @"deniedReads":@(deniedReads),
             @"pending":@(pendingCamera.count), @"denied":@(refusedCamera),
             @"requests":@(cameraRequests), @"completions":@(cameraReplies),
             @"blockedStarts":@(blockedStarts)};
  }
}
