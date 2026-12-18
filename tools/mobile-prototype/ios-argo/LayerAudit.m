// Read a private CA archive without replaying the app or logging text.
#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
@interface CAPackage : NSObject
+ (instancetype)packageWithData:(NSData *)data type:(NSString *)type options:(id)options error:(NSError **)error;
@property(readonly) CALayer *rootLayer;
@end
static void walk(CALayer *layer,int depth) {
  CGRect r = layer.frame;
  printf("%*s%s %.0f,%.0f %.0fx%.0f %s%s %.2f %s %s\n",depth,"",
    NSStringFromClass(layer.class).UTF8String,r.origin.x,r.origin.y,r.size.width,r.size.height,
    layer.contents?"C":"-",layer.hidden?"H":"-",layer.opacity,
    [layer.animationKeys componentsJoinedByString:@","].UTF8String ?: "",
    [layer.name hasPrefix:@"source-"]||[layer.name hasPrefix:@"portal-"] ? layer.name.UTF8String : "");
  for(CALayer *c in layer.sublayers) walk(c,depth+1);
}
int main(int count,char **args) { @autoreleasepool {
  if(count!=2) return 2;
  CAPackage *p=[CAPackage packageWithData:[NSData dataWithContentsOfFile:@(args[1])]
      type:@"com.apple.coreanimation-archive" options:nil error:NULL];
  if(!p.rootLayer) return 1;
  walk(p.rootLayer,0);
  return 0;
}}
