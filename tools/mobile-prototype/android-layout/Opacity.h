// A mounted image is retained by the display list that owns it. Detached
// display lists must not start drawing a later mount's pixels.
@interface IconLayer : NSObject
@property(nonatomic,strong) NSImage *pixels;
@property(nonatomic,strong) ProbeClock *clock;
@end
@implementation IconLayer
-(void)stop {
  [self.clock invalidate];
  self.clock=nil;
}
-(void)sample:(NSString *)command source:(const char *)source {
  NSData *data=exchangeField(command);
  if(data.length<=21)[NSException raise:@"Android" format:@"Missing alpha frame"];
  const uint8_t *p=data.bytes;
  uint32_t bits=OSReadBigInt32(p,1);
  float alpha;
  memcpy(&alpha,&bits,4);
  self.pixels=[[NSImage alloc] initWithData:[data subdataWithRange:NSMakeRange(21,data.length-21)]];
  if(!self.pixels)[NSException raise:@"Android" format:@"Invalid alpha frame"];
  fprintf(stderr,"source mountedOpacity %s %llu %.8f %llu %d\n",source,
          (unsigned long long)OSReadBigInt64(p,5),alpha,(unsigned long long)OSReadBigInt64(p,13),p[0]);
  [surface setNeedsDisplay:YES];
  if(!p[0])[self stop];
  else if(!self.clock){
    self.clock=[ProbeClock new];
    self.clock.target=self;
    self.clock.selector=@selector(step:);
    [self.clock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
}
-(void)step:(ProbeClock *)sender {
  [self sample:@"stepIcon" source:sender.fallback?"timer":"display"];
}
@end
static IconLayer *liveIcon;
bool animate_icon(const char *config){
  if(!liveIcon || !editMounted)return false;
  [liveIcon sample:[NSString stringWithFormat:@"animateIcon %s",config]
             source:liveIcon.clock?"interrupt":"start"];
  return true;
}

void icon_visibility(bool visible){
  if(!liveIcon.clock)return;
  fprintf(stderr,"source mountedClock %s\n",visible?"resume":"pause");
  liveIcon.clock.paused=!visible;
  if(visible)[liveIcon sample:@"stepIcon" source:"resume"];
}
