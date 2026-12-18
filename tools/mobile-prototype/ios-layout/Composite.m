// Draws layer archives from the iOS process with the Mac's own Core Animation, on the GPU and
// off screen. Arguments: the PNG to write, then one archive for each window, back to front.
#import <ImageIO/ImageIO.h>
#import <Metal/Metal.h>
#import <QuartzCore/QuartzCore.h>

static const int width = 1206, height = 2622, scale = 3;

@interface CAPackage : NSObject
+ (instancetype)packageWithData:(NSData *)data
                           type:(NSString *)type
                        options:(id)options
                          error:(NSError **)error;
@property(readonly) CALayer *rootLayer;
@end

static void collect(CALayer *layer, NSMutableDictionary *sources, NSMutableArray *portals) {
  if ([layer.name hasPrefix:@"source-"]) sources[layer.name] = layer;
  if ([layer.name hasPrefix:@"portal-"]) [portals addObject:layer];
  for (CALayer *child in layer.sublayers) collect(child, sources, portals);
}

// Server.m named both ends of each portal, because the archive drops the link.
static void joinPortals(CALayer *root) {
  NSMutableDictionary *sources = [NSMutableDictionary new];
  NSMutableArray *portals = [NSMutableArray new];
  collect(root, sources, portals);
  for (CALayer *portal in portals)
    [portal setValue:sources[[portal.name substringFromIndex:7]] forKey:@"sourceLayer"];
}

static CALayer *window(NSString *file) {
  NSError *error = nil;
  CAPackage *package = [CAPackage packageWithData:[NSData dataWithContentsOfFile:file]
                                             type:@"com.apple.coreanimation-archive"
                                          options:nil
                                            error:&error];
  CALayer *root = package.rootLayer;
  if (!root) {
    fprintf(stderr, "no layers in %s: %s\n", file.UTF8String, error.description.UTF8String);
    exit(1);
  }
  joinPortals(root);
  root.anchorPoint = CGPointZero;
  root.position = CGPointZero;
  root.hidden = NO;
  return root;
}

static CALayer *screen(int count, char **files) {
  CALayer *pixels = [CALayer layer];
  pixels.anchorPoint = CGPointZero;
  pixels.bounds = CGRectMake(0, 0, width, height);
  pixels.geometryFlipped = YES;
  CALayer *points = [CALayer layer];
  points.anchorPoint = CGPointZero;
  points.bounds = CGRectMake(0, 0, width / scale, height / scale);
  points.transform = CATransform3DMakeScale(scale, scale, 1);
  for (int i = 0; i < count; i++) [points addSublayer:window(@(files[i]))];
  [pixels addSublayer:points];
  return pixels;
}

static id<MTLTexture> draw(CALayer *layer, CGColorSpaceRef space) {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  MTLTextureDescriptor *kind =
      [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm
                                                         width:width
                                                        height:height
                                                     mipmapped:NO];
  kind.usage = MTLTextureUsageRenderTarget | MTLTextureUsageShaderRead | MTLTextureUsageShaderWrite;
  kind.storageMode = MTLStorageModeShared;
  id<MTLTexture> texture = [device newTextureWithDescriptor:kind];
  id<MTLCommandQueue> queue = [device newCommandQueue];
  CARenderer *renderer = [CARenderer rendererWithMTLTexture:texture
                                                    options:@{
                                                      kCARendererColorSpace : (__bridge id)space,
                                                      kCARendererMetalCommandQueue : queue
                                                    }];
  renderer.layer = layer;
  renderer.bounds = layer.bounds;
  [CATransaction flush];
  // Glass samples what lies behind it, so it needs a second frame.
  for (int i = 0; i < 2; i++) {
    double start = CACurrentMediaTime();
    [renderer beginFrameAtTime:start timeStamp:NULL];
    [renderer addUpdateRect:renderer.bounds];
    [renderer render];
    [renderer endFrame];
    id<MTLCommandBuffer> end = [queue commandBuffer];
    [end commit];
    [end waitUntilCompleted];
    fprintf(stderr, "frame %.1f ms\n", (CACurrentMediaTime() - start) * 1e3);
  }
  return texture;
}

static void save(id<MTLTexture> texture, CGColorSpaceRef space, NSString *file) {
  const int row = width * 4;
  NSMutableData *bytes = [NSMutableData dataWithLength:row * height];
  // The renderer's first row is the bottom of the screen.
  for (int y = 0; y < height; y++)
    [texture getBytes:(char *)bytes.mutableBytes + (height - 1 - y) * row
          bytesPerRow:row
           fromRegion:MTLRegionMake2D(0, y, width, 1)
          mipmapLevel:0];
  CGContextRef context =
      CGBitmapContextCreate(bytes.mutableBytes, width, height, 8, row, space,
                            (CGBitmapInfo)kCGImageAlphaNoneSkipFirst | kCGBitmapByteOrder32Little);
  CGImageRef image = CGBitmapContextCreateImage(context);
  CGImageDestinationRef out = CGImageDestinationCreateWithURL(
      (__bridge CFURLRef)[NSURL fileURLWithPath:file], CFSTR("public.png"), 1, NULL);
  CGImageDestinationAddImage(out, image, NULL);
  CGImageDestinationFinalize(out);
}

int main(int count, char **words) {
  @autoreleasepool {
    if (count < 3) return 2;
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    save(draw(screen(count - 2, words + 2), space), space, @(words[1]));
  }
}
