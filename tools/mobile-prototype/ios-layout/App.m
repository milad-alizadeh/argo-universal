// Runs an unmodified iOS app without a simulator device. Inserted into the app's own process,
// it takes the place of UIApplicationMain, which would wait for SpringBoard.
#import "Server.h"
#import <objc/message.h>
#import <objc/runtime.h>

static UIWindowScene *scene;
static id<UIApplicationDelegate> app;
static id<UIWindowSceneDelegate> page;

// iOS makes these itself, so their headers offer no initialiser.
static id create(Class owner) { return ((id(*)(Class, SEL))objc_msgSend)(owner, sel_getUid("new")); }

// What iOS hands the app when a link opens it.
@interface PhoneOptions : UISceneOpenURLOptions
@end
@implementation PhoneOptions
- (NSString *)sourceApplication { return nil; }
- (id)annotation { return nil; }
- (BOOL)openInPlace { return NO; }
- (id)eventAttribution { return nil; }
@end

@interface PhoneLink : UIOpenURLContext
@property(nonatomic) NSURL *address;
@end
@implementation PhoneLink
- (NSURL *)URL { return self.address; }
- (UISceneOpenURLOptions *)options { return create(PhoneOptions.class); }
@end

static NSSet *linkSet(NSString *address) {
  PhoneLink *link = create(PhoneLink.class);
  link.address = [NSURL URLWithString:address];
  return [NSSet setWithObject:link];
}

// What the scene opens with. PHONE_LINK opens the app on a link.
@interface PhoneLaunch : UISceneConnectionOptions
@end
@implementation PhoneLaunch
- (NSSet *)URLContexts {
  const char *address = getenv("PHONE_LINK");
  return address ? linkSet(@(address)) : [NSSet set];
}
- (NSSet *)userActivities { return [NSSet set]; }
- (NSString *)sourceApplication { return nil; }
- (NSString *)handoffUserActivityType { return nil; }
- (id)shortcutItem { return nil; }
- (id)notificationResponse { return nil; }
- (id)cloudKitShareMetadata { return nil; }
@end

static void tell(NSString *name, id object) {
  [NSNotificationCenter.defaultCenter postNotificationName:name object:object];
}

static void openLink(NSString *address) {
  [page scene:scene openURLContexts:(id)linkSet(address)];
}

NSArray<UIWindow *> *phone_windows(void) {
  NSPredicate *visible = [NSPredicate predicateWithFormat:@"hidden == NO"];
  return [[scene.windows filteredArrayUsingPredicate:visible]
      sortedArrayUsingDescriptors:@[ [NSSortDescriptor sortDescriptorWithKey:@"windowLevel"
                                                                   ascending:YES] ]];
}

// Each view with its frame and the safe area it sees.
static void listViews(UIView *view, int depth, NSMutableArray *lines) {
  UIEdgeInsets safe = view.safeAreaInsets;
  [lines addObject:[NSString stringWithFormat:@"%*s%@ %@ safe %g %g", depth, "", view.class,
                                              NSStringFromCGRect(view.frame), safe.top,
                                              safe.bottom]];
  for (UIView *child in view.subviews) listViews(child, depth + 1, lines);
}

static void reply(id value) {
  NSData *data = [NSJSONSerialization dataWithJSONObject:value options:0 error:NULL];
  fwrite(data.bytes, 1, data.length, stdout);
  fputc('\n', stdout);
  fflush(stdout);
}

// An animation without an end is not motion: a blinking text cursor repeats for ever, and glass
// binds itself to the layer it follows with one of endless length.
static BOOL ends(CALayer *layer) {
  for (NSString *key in layer.animationKeys) {
    CAAnimation *animation = [layer animationForKey:key];
    BOOL endless = animation.repeatCount > 1e6 || animation.repeatDuration > 1e6 || animation.duration > 1e6;
    if (!endless) return YES;
  }
  return NO;
}

static int moving(CALayer *layer) {
  int count = ends(layer);
  for (CALayer *child in layer.sublayers) count += moving(child);
  return count;
}

// One archive for each visible window, back to front, and how many layers are still animating.
static void writeLayers(NSString *prefix) {
  NSArray *windows = [phone_windows() arrayByAddingObject:phone_bars(scene)];
  [CATransaction flush];
  NSMutableArray *files = [NSMutableArray new];
  int animating = 0;
  for (UIWindow *window in windows) {
    animating += moving(window.layer);
    NSString *file = [prefix stringByAppendingFormat:@".%lu.caar", (unsigned long)files.count];
    [phone_layers(window.layer) writeToFile:file atomically:YES];
    [files addObject:file];
  }
  reply(@{@"layers" : files, @"moving" : @(animating)});
}

static void drag(NSDictionary *order) {
  NSArray<NSNumber *> *from = order[@"from"], *to = order[@"to"] ?: from;
  phone_drag(CGPointMake(from[0].doubleValue, from[1].doubleValue),
             CGPointMake(to[0].doubleValue, to[1].doubleValue),
             [order[@"seconds"] ?: @0.06 doubleValue], ^{ reply(@{@"ok" : @YES}); });
}

// One JSON object for each order and each answer.
static void obey(NSString *line) {
  NSDictionary *order =
      [NSJSONSerialization JSONObjectWithData:[line dataUsingEncoding:NSUTF8StringEncoding]
                                      options:0
                                        error:NULL];
  if (order[@"layers"]) writeLayers(order[@"layers"]);
  else if (order[@"from"]) drag(order);
  else if (order[@"type"]) reply(@{@"ok" : @(phone_type(order[@"type"]))});
  else if (order[@"activate"]) reply(@{@"ok" : @(phone_activate(order[@"activate"]))});
  else if (order[@"controls"]) reply(@{@"controls" : phone_controls()});
  else if (order[@"views"]) {
    NSMutableArray *lines = [NSMutableArray new];
    for (UIWindow *window in phone_windows()) listViews(window, 0, lines);
    reply(@{@"views" : lines});
  }
  else if (order[@"open"]) {
    openLink(order[@"open"]);
    reply(@{@"ok" : @YES});
  } else reply(@{@"error" : @"unknown order"});
}

static void listen(void) {
  [NSThread detachNewThreadWithBlock:^{
    char line[4096];
    while (fgets(line, sizeof line, stdin)) {
      line[strcspn(line, "\n")] = 0;
      NSString *text = @(line);
      dispatch_async(dispatch_get_main_queue(), ^{ obey(text); });
    }
    exit(0);
  }];
}

static void connectScene(UIApplication *application) {
  NSDictionary *manifest = NSBundle.mainBundle.infoDictionary[@"UIApplicationSceneManifest"];
  NSArray *roles = manifest[@"UISceneConfigurations"][@"UIWindowSceneSessionRoleApplication"];
  NSString *name = roles.firstObject[@"UISceneDelegateClassName"];
  Class owner = NSClassFromString(name) ?: NSClassFromString(name.pathExtension);
  page = [owner new];
  scene.delegate = page;
  [page scene:scene willConnectToSession:scene.session options:create(PhoneLaunch.class)];
  tell(UISceneWillConnectNotification, scene);
  [page sceneWillEnterForeground:scene];
  tell(UIApplicationWillEnterForegroundNotification, application);
  [page sceneDidBecomeActive:scene];
  tell(UISceneDidActivateNotification, scene);
  tell(UIApplicationDidBecomeActiveNotification, application);
}

static int runApp(int count, char **words, NSString *principal, NSString *delegate) {
  @autoreleasepool {
    scene = phone_scene();
    phone_events();
    UIApplication *application = UIApplication.sharedApplication;
    app = [NSClassFromString(delegate) new];
    application.delegate = app;
    if ([app respondsToSelector:@selector(application:willFinishLaunchingWithOptions:)])
      [app application:application willFinishLaunchingWithOptions:nil];
    [app application:application didFinishLaunchingWithOptions:nil];
    tell(UIApplicationDidFinishLaunchingNotification, application);
    phone_accessibility();
    connectScene(application);
    listen();
    reply(@{@"ready" : @YES});
  }
  // This readies UIKit, then returns because no SpringBoard answers.
  ((void (*)(id, SEL))objc_msgSend)(UIApplication.sharedApplication, sel_getUid("_run"));
  phone_run();
  return 0;
}

static BOOL isDelegate(Class owner) {
  for (; owner; owner = class_getSuperclass(owner))
    if (class_conformsToProtocol(owner, @protocol(UIApplicationDelegate))) return YES;
  return NO;
}

// The app's own delegate: the class in its own module that declares itself one.
static NSString *delegateName(void) {
  unsigned count = 0;
  const char **names =
      objc_copyClassNamesForImage(NSBundle.mainBundle.executablePath.UTF8String, &count);
  NSString *module = [NSBundle.mainBundle.infoDictionary[@"CFBundleExecutable"]
      stringByAppendingString:@"."];
  NSString *found = nil;
  for (unsigned i = 0; i < count && !found; i++) {
    Class owner = objc_getClass(names[i]);
    if ([NSStringFromClass(owner) hasPrefix:module] && isDelegate(owner))
      found = NSStringFromClass(owner);
  }
  free(names);
  return found;
}

// Swift passes each optional string as two words. The names are looked up instead.
static int runSwiftApp(int count, char **words, long a, long b, long c, long d) {
  return runApp(count, words, nil, delegateName());
}
extern int swiftMain(int, char **, long, long, long, long)
    __asm__("_$s5UIKit17UIApplicationMainys5Int32VAD_SpySpys4Int8VGGSgSSSgAJtF");

__attribute__((used, section("__DATA,__interpose"))) static const struct {
  const void *ours, *theirs;
} taken[] = {{runApp, UIApplicationMain}, {runSwiftApp, swiftMain}};
