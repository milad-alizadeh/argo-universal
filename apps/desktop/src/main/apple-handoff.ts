import type { AppleHandoffUserInfo } from '@repo/contracts';
import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import { listenWhenPageAsks, type PageEvents, PageInbox } from './page-inbox';

export type ContinueActivityListener = (
  event: { preventDefault(): void },
  type: string,
  userInfo: AppleHandoffUserInfo,
) => void;

export interface ContinuedActivitiesHost {
  inbox: PageInbox<AppleHandoffUserInfo>;
  showWindow: () => void;
}

/*
 * Apple Handoff on the Mac: macOS hands a continued activity over as an event, which can come before the window
 * is ready. Its user info goes to the page as it is; the page reads it and decides where to go (ADR-0076).
 */
export function followContinuedActivities(
  onContinueActivity: (listener: ContinueActivityListener) => void,
  { inbox, showWindow }: ContinuedActivitiesHost,
): void {
  onContinueActivity((event, type, userInfo): void => {
    if (type !== appleHandoffActivityType) return;

    event.preventDefault();
    inbox.receive(userInfo);
    showWindow();
  });
}

// What the main process needs of the system for Apple Handoff.
export interface AppleHandoffSystem extends PageEvents {
  send(channel: string, userInfo: AppleHandoffUserInfo): void;
  onContinueActivity(listener: ContinueActivityListener): void;
}

// Opens a place continued by Apple Handoff in the running App, or in the one the activity started.
export function connectAppleHandoff(
  system: AppleHandoffSystem,
  {
    windowOrigin,
    showWindow,
  }: { windowOrigin: string; showWindow: () => void },
): void {
  const inbox = new PageInbox<AppleHandoffUserInfo>((userInfo): void =>
    system.send('apple-handoff:continue', userInfo),
  );

  listenWhenPageAsks(system, inbox, {
    ready: 'apple-handoff:ready',
    windowOrigin,
  });
  followContinuedActivities(
    (listener): void => system.onContinueActivity(listener),
    { inbox, showWindow },
  );
}
