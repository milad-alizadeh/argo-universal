#pragma once
#import <UIKit/UIKit.h>
@class UIWindow, UINavigationController;
@interface UIApplication:NSObject
+(instancetype)sharedApplication;
@property(strong) UIWindow *keyWindow;
@end
@interface UIViewController:NSObject
@property(strong) UIView *view;
@property(weak) UIViewController *parentViewController;
@property(readonly) UINavigationController *navigationController;
@property(readonly) BOOL isMovingToParentViewController,isMovingFromParentViewController;
@property(weak) UIWindow *window;
-(instancetype)initWithNibName:(NSString*)name bundle:(NSBundle*)bundle;
-(void)willMoveToParentViewController:(UIViewController*)parent;
-(void)didMoveToParentViewController:(UIViewController*)parent;
-(void)viewWillAppear:(BOOL)animated;
-(void)viewWillDisappear:(BOOL)animated;
-(void)viewDidAppear:(BOOL)animated;
-(void)viewDidDisappear:(BOOL)animated;
@end
@interface UIWindow:NSObject
@property(strong) UIViewController *rootViewController;
-(void)makeKeyAndVisible;
@end
@interface UINavigationController:UIViewController
@property(copy) NSArray<UIViewController*> *viewControllers;
@property(readonly) UIViewController *topViewController;
-(void)pushViewController:(UIViewController*)controller animated:(BOOL)animated;
-(UIViewController*)popViewControllerAnimated:(BOOL)animated;
@end
@interface UIView(Containment)
-(void)setFrame:(CGRect)frame;
@property(weak) UIView *reactSuperview;
@property(weak) UIViewController *reactViewController;
-(void)addSubview:(UIView*)child;
-(void)didMoveToWindow;
@end
@interface UIViewController(Containment)
-(void)addChildViewController:(UIViewController*)child;
@end
