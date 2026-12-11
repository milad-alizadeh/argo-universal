#import <Foundation/Foundation.h>
#import <WebRTC/WebRTC.h>

NS_ASSUME_NONNULL_BEGIN

/// Reads a peer connection that react-native-webrtc owns, from native code.
@interface ArgoPeerStats : NSObject

/// Asks the peer connection `webRTCModule` keeps under this id for its stats; answers nil when the module is not react-native-webrtc's, or the connection is closed or gone.
+ (void)readFor:(NSNumber *)peerConnectionId
             in:(id)webRTCModule
     completion:(void (^)(RTCStatisticsReport *_Nullable report))completion;

@end

NS_ASSUME_NONNULL_END
