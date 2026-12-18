#pragma once
// Called by the compatibility navigation controller, exclusively on the main thread.
void prepareTransition(UIViewController *from, UIViewController *to);
void completeTransition(void);
extern "C" void startTransitionClock(double epoch,double duration);
extern "C" double transitionPosition(void);
