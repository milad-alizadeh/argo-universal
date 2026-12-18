// TextView measurement is synchronous during Yoga layout. Batch final mounts
// and retain the returned pixels with each scene during a transition.
extern "C" NSData *label_request(NSString *,id);
static NSMutableArray *labels;
static NSMutableDictionary *labelImages;
static NSSize androidMeasure(NSDictionary *d,int width){
  static NSCache *cache;
  if(!cache){cache=[NSCache new];cache.countLimit=256;}
  NSDictionary *key=@{@"text":d[@"text"],@"style":d[@"style"],@"limit":@(width)};
  NSValue *value=[cache objectForKey:key];
  if(value)return value.sizeValue;
  NSData *reply=label_request(@"navMeasure",key);
  if(reply.length!=8)[NSException raise:@"Android" format:@"Invalid TextView measurement"];
  NSSize size=NSMakeSize(OSReadBigInt32(reply.bytes,0)/2.,OSReadBigInt32(reply.bytes,4)/2.);
  [cache setObject:[NSValue valueWithSize:size] forKey:key];
  return size;
}
static void androidPixels(NSString *key,NSRect content){
  NSDictionary *images=labelImages;
  enqueue_paint(^{
    NSImage *image=images[key];
    if(!image)[NSException raise:@"Android" format:@"Missing Android layer %@",key];
    [image drawInRect:content fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
  });
}
static unsigned argb(NSColor *color){
  if(!color)return 0;
  NSColor *rgb=[color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return (unsigned(lround(rgb.alphaComponent*255))<<24)|(unsigned(lround(rgb.redComponent*255))<<16)|
    (unsigned(lround(rgb.greenComponent*255))<<8)|unsigned(lround(rgb.blueComponent*255));
}
static void mountHint(NSDictionary *d,NSRect r){
  if(NSIsEmptyRect(r))return;
  [labels addObject:@{@"tag":d[@"tag"],@"hint":d[@"placeholder"]?:@"",@"hintColor":d[@"hintColor"],
    @"text":d[@"value"]?:@"",@"style":d[@"style"],@"x":@(lround(r.origin.x*2)),@"y":@(lround(r.origin.y*2)),
    @"w":@(lround(r.size.width*2)),@"h":@(lround(r.size.height*2))}];
  androidPixels([d[@"tag"] stringValue],r);
}
static void mountImage(NSDictionary *d,NSRect r){
  int w=lround(r.size.width*2),h=lround(r.size.height*2);
  if(w<1 || h<1)return;
  NSMutableDictionary *spec=[@{@"tag":d[@"tag"],@"x":@(lround(r.origin.x*2)),@"y":@(lround(r.origin.y*2)),@"w":@(w),@"h":@(h)} mutableCopy];
  if(d[@"vector"])spec[@"vector"]=d[@"vector"];
  else {
    spec[@"bitmap"]=d[@"asset"];
    spec[@"resizeMode"]=d[@"resizeMode"];
  }
  [labels addObject:spec];
  androidPixels([@"image" stringByAppendingString:[d[@"tag"] stringValue]],r);
}
static void mountBox(NSDictionary *d,NSRect r,NSColor *fill,NSColor *stroke){
  int w=lround(r.size.width*2),h=lround(r.size.height*2);
  if(w<1||h<1)return;
  NSDictionary *s=d[@"style"];
  [labels addObject:@{@"tag":d[@"tag"],@"fill":@(argb(fill)),@"stroke":@(argb(stroke)),
    @"strokeWidth":@(stroke?[s[@"borderWidth"] doubleValue]:0),@"radius":s[@"borderRadius"]?:@0,
    @"x":@(lround(r.origin.x*2)),@"y":@(lround(r.origin.y*2)),@"w":@(w),@"h":@(h)}];
  androidPixels([@"box" stringByAppendingString:[d[@"tag"] stringValue]],r);
}
static void mountLabel(NSDictionary *d,NSRect r,YGNodeRef n){
  CGFloat l=YGNodeLayoutGetPadding(n,YGEdgeLeft),t=YGNodeLayoutGetPadding(n,YGEdgeTop);
  NSRect content=NSMakeRect(r.origin.x+l,r.origin.y+t,
    r.size.width-l-YGNodeLayoutGetPadding(n,YGEdgeRight),
    r.size.height-t-YGNodeLayoutGetPadding(n,YGEdgeBottom));
  if(NSIsEmptyRect(content))return;
  [labels addObject:@{@"tag":d[@"tag"],@"text":d[@"text"],@"style":d[@"style"],
    @"x":@(lround(content.origin.x*2)),@"y":@(lround(content.origin.y*2)),
    @"w":@(lround(content.size.width*2)),@"h":@(lround(content.size.height*2))}];
  NSString *key=[d[@"tag"] stringValue];
  androidPixels(key,content);
}
static void finishLabels(NSString *treeKey){
  // navMount detaches every child if the responder projection changes.
  static NSString *mountedTree;
  static NSArray *mountedLabels;
  static NSDictionary *mountedPixels;
  if([mountedTree isEqual:treeKey] && [mountedLabels isEqual:labels]){
    [labelImages addEntriesFromDictionary:mountedPixels];
    fprintf(stderr,"source AndroidLabels reuse=%lu\n",labels.count);
    return;
  }
  // Static viewport, LTR and font scale. Cache only immutable layer pixels.
  // Always send the full mount so live tags, bounds and callbacks are current.
  static NSCache *cache;
  if(!cache){
    cache=[NSCache new];
    cache.totalCostLimit=32*1024*1024;
    cache.countLimit=128;
  }
  NSMutableArray *batch=[NSMutableArray new];
  NSMutableDictionary *pending=[NSMutableDictionary new];
  for(NSDictionary *spec in labels){
    NSString *key=[spec[@"tag"] stringValue];
    if(spec[@"vector"]||spec[@"bitmap"])key=[@"image" stringByAppendingString:key];
    if(spec[@"fill"])key=[@"box" stringByAppendingString:key];
    NSMutableDictionary *appearance=[spec mutableCopy];
    [appearance removeObjectsForKeys:@[@"tag",@"x",@"y"]];
    NSImage *pixels=[cache objectForKey:appearance];
    if(pixels){
      labelImages[key]=pixels;
      NSMutableDictionary *entry=[spec mutableCopy];
      entry[@"mountedOnly"]=@YES;
      [batch addObject:entry];
    } else {
      pending[key]=appearance;
      [batch addObject:spec];
    }
  }
  NSData *reply=label_request(@"navLabels",batch);
  NSDictionary *encoded=[NSJSONSerialization JSONObjectWithData:reply options:0 error:nullptr];
  if(!encoded || encoded.count!=pending.count)[NSException raise:@"Android" format:@"Incomplete label batch"];
  for(NSString *key in encoded){
    NSData *png=[[NSData alloc] initWithBase64EncodedString:encoded[key] options:0];
    NSDictionary *signature=pending[key];
    NSImage *image=[[NSImage alloc] initWithData:png];
    if(!signature || !image)[NSException raise:@"Android" format:@"Invalid layer %@",key];
    labelImages[key]=image;
    [cache setObject:image forKey:signature cost:4*[signature[@"w"] unsignedIntegerValue]*[signature[@"h"] unsignedIntegerValue]];
  }
  mountedTree=[treeKey copy];
  mountedLabels=[labels copy];
  mountedPixels=[labelImages copy];
  fprintf(stderr,"source AndroidLabels count=%lu bytes=%lu\n",labels.count,reply.length);
}
