#import "PeerStats.h"

// `peerConnections` and `workerQueue` are public in this header but not a promised API: a react-native-webrtc upgrade that changes them fails to compile here.
#import <react-native-webrtc/WebRTCModule.h>

@implementation ArgoPeerStats

+ (void)readFor:(NSNumber *)peerConnectionId
             in:(id)webRTCModule
     completion:(void (^)(RTCStatisticsReport *_Nullable report))completion {
  if (![webRTCModule isKindOfClass:[WebRTCModule class]]) {
    completion(nil);
    return;
  }

  WebRTCModule *module = webRTCModule;

  // react-native-webrtc reads and changes `peerConnections` on its worker queue.
  dispatch_async(module.workerQueue, ^{
    RTCPeerConnection *peerConnection = module.peerConnections[peerConnectionId];

    // A closed connection stays in `peerConnections` until JavaScript lets go of it.
    if (peerConnection == nil || peerConnection.signalingState == RTCSignalingStateClosed) {
      completion(nil);
      return;
    }

    [peerConnection statisticsWithCompletionHandler:^(RTCStatisticsReport *report) {
      completion(report);
    }];
  });
}

@end
