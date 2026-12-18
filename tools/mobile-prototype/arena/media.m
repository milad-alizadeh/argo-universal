#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <Cocoa/Cocoa.h>

// Only the bundled, silent test clip. Decode video samples without an audio session.
@interface LocalClip : NSObject
@property(nonatomic,strong) AVAssetReader *reader;
@property(nonatomic,strong) AVAssetReaderTrackOutput *video;
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSImage *frame;
@property(nonatomic,weak) NSView *surface;
@property(nonatomic,strong) CADisplayLink *clock;
@property(nonatomic) double start;
@property(nonatomic) double next;
@end
@implementation LocalClip
- (void)restart {
  AVURLAsset *asset=[AVURLAsset URLAssetWithURL:self.url options:nil];
  NSError *error=nil;
  self.reader=[[AVAssetReader alloc] initWithAsset:asset error:&error];
  AVAssetTrack *track=[asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
  if(!track||!self.reader){fprintf(stderr,"Unreadable local video\n");exit(1);}
  self.video=[[AVAssetReaderTrackOutput alloc] initWithTrack:track outputSettings:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA)}];
  [self.reader addOutput:self.video];
  if(![self.reader startReading]){fprintf(stderr,"Read failed\n");exit(1);}
  self.start=CACurrentMediaTime();
  self.next=0;
}
- (void)advance:(CADisplayLink *)sender {
  @autoreleasepool {
    double time=CACurrentMediaTime()-self.start;
    if(time<self.next)return;
    CMSampleBufferRef sample=[self.video copyNextSampleBuffer];
    if(!sample){[self restart];return;}
    double pts=CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample));
    double duration=CMTimeGetSeconds(CMSampleBufferGetDuration(sample));
    self.next=pts+(isfinite(duration)&&duration>0?duration:1.0/30);
    CIImage *img=[CIImage imageWithCVPixelBuffer:CMSampleBufferGetImageBuffer(sample)];
    self.frame=[[NSImage alloc] initWithSize:img.extent.size];
    [self.frame addRepresentation:[NSCIImageRep imageRepWithCIImage:img]];
    CFRelease(sample);
    if(sender)self.surface.needsDisplay=YES;
  }
}
@end
NSImage *clipFrame(NSString *path,NSView *view) {
  static LocalClip *clip;
  if(!clip){
    clip=[LocalClip new];
    clip.url=[NSURL fileURLWithPath:path];
    clip.surface=view;
    [clip restart];
    [clip advance:nil];
    clip.clock=[view displayLinkWithTarget:clip selector:@selector(advance:)];
    [clip.clock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    fprintf(stderr,"source local AVAssetReader video\n");
  }
  return clip.frame;
}
