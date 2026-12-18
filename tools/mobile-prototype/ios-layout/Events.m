// Starts UIKit's own touch pipeline. UIApplicationMain would do this, then wait for SpringBoard.
#import "Server.h"
#import <mach-o/dyld.h>
#import <mach-o/nlist.h>
#import <objc/message.h>
#import <objc/runtime.h>

// UIKit exports none of this, but its symbol table names it.
static void *privateSymbol(const struct mach_header_64 *image, long slide, const char *name) {
  struct symtab_command *table = NULL;
  struct segment_command_64 *link = NULL;
  struct load_command *command = (void *)(image + 1);
  for (uint32_t i = 0; i < image->ncmds; i++) {
    struct segment_command_64 *segment = (void *)command;
    if (command->cmd == LC_SYMTAB) table = (void *)command;
    if (command->cmd == LC_SEGMENT_64 && !strcmp(segment->segname, SEG_LINKEDIT)) link = segment;
    command = (void *)((char *)command + command->cmdsize);
  }
  char *base = (char *)link->vmaddr + slide - link->fileoff;
  struct nlist_64 *symbols = (void *)(base + table->symoff);
  for (uint32_t i = 0; i < table->nsyms; i++)
    if (symbols[i].n_value && !strcmp(base + table->stroff + symbols[i].n_un.n_strx, name))
      return (void *)(symbols[i].n_value + slide);
  return NULL;
}

static void *inside(const char *framework, const char *name) {
  for (uint32_t i = 0; i < _dyld_image_count(); i++)
    if (strstr(_dyld_get_image_name(i), framework))
      return privateSymbol((void *)_dyld_get_image_header(i), _dyld_get_image_vmaddr_slide(i), name);
  return NULL;
}

// Touches come from phone_hid below. There is no BackBoard to send any.
extern void BKSHIDEventRegisterEventCallbackOnQueue(void *, void *, void *, void *);
static void noBackBoard(void *callback, void *owner, void *context, void *queue) {}
__attribute__((used, section("__DATA,__interpose"))) static const struct {
  const void *ours, *theirs;
} taken[] = {{noBackBoard, BKSHIDEventRegisterEventCallbackOnQueue}};

static id fetcher;

// Call before -[UIApplication _run], which attaches the fetcher to the main run loop.
void phone_events(void) {
  CFRunLoopAddCommonMode(CFRunLoopGetMain(), (__bridge CFStringRef)UITrackingRunLoopMode);
  id (*make)(id, void (^)(id)) = inside("/UIKitCore.framework/", "-[UIEventFetcher initWithWorkloopConfigurationBlock:]");
  void (*schedule)(void *) = inside("/UIKitCore.framework/", "__UIUpdateSchedulerStart");
  void *scheduler = inside("/UIKitCore.framework/", "__UIUpdateCycleMainScheduler");
  if (!make || !schedule || !scheduler) {
    fprintf(stderr, "ios-layout: this UIKit starts its touches another way\n");
    return;
  }
  schedule(scheduler);
  // The initialiser takes over the reference that alloc returns.
  id blank = ((id(*)(Class, SEL))objc_msgSend)(objc_getClass("UIEventFetcher"), sel_getUid("alloc"));
  fetcher = make((__bridge id)CFBridgingRetain(blank), ^(id workloop) {});
  Ivar slot = class_getInstanceVariable(UIApplication.class, "_eventFetcher");
  object_setIvarWithStrongDefault(UIApplication.sharedApplication, slot, fetcher);
}

void phone_hid(const void *event) {
  ((void (*)(id, SEL, const void *))objc_msgSend)(fetcher, sel_getUid("_receiveHIDEvent:"), event);
}

// Scrolling puts the run loop in a mode of its own, on top of a stack that SpringBoard's reply
// would have set up. This loop always runs in the mode on top.
void phone_run(void) {
  const char *events = "/GraphicsServices.framework/";
  CFRunLoopRef *loop = inside(events, "___eventRunLoop");
  CFArrayRef *modes = inside(events, "___runLoopModeStack");
  void (*push)(CFStringRef) = inside(events, "_GSEventPushRunLoopMode");
  *loop = CFRunLoopGetMain();
  push(kCFRunLoopDefaultMode);
  while (true) @autoreleasepool {
    CFIndex last = CFArrayGetCount(*modes) - 1;
    CFStringRef mode = last < 0 ? kCFRunLoopDefaultMode : CFArrayGetValueAtIndex(*modes, last);
    if (CFRunLoopRunInMode(mode, 1e9, false) == kCFRunLoopRunFinished) usleep(1000);
  }
}
