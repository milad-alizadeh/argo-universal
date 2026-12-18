#import <UIKit/UIKit.h>

// Readies UIKit in a process that no simulator device owns.
UIWindowScene *_Nonnull phone_scene(void);
NSData *_Nullable phone_layers(CALayer *_Nonnull layer);

// Shared by Server.m and Clock.m.
void phone_replace(Class _Nonnull owner, const char *_Nonnull name, id _Nonnull block);
void phone_clock(void);
void phone_display(void);

// Events.m starts UIKit's touch pipeline and feeds it.
void phone_events(void);
void phone_run(void);
void phone_hid(const void *_Nonnull event);

// StatusBar.m: what the system draws over every app.
UIWindow *_Nonnull phone_bars(UIWindowScene *_Nonnull scene);
void phone_bar_touched(CGPoint point);

// Touch.m acts on the visible windows, back to front, that App.m keeps.
NSArray<UIWindow *> *_Nonnull phone_windows(void);
void phone_drag(CGPoint from, CGPoint to, double seconds, void (^_Nonnull done)(void));
void phone_accessibility(void);
BOOL phone_type(NSString *_Nonnull text);
NSArray *_Nonnull phone_controls(void);
BOOL phone_activate(NSString *_Nonnull label);
