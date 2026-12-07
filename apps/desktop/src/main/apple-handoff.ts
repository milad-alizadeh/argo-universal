import type { AppleHandoffPlace, AppleHandoffUserInfo } from '@repo/contracts';
import { appleHandoffActivityType } from '@repo/contracts/product-identity';
import { z } from 'zod';
import {
  listenWhenPageAsks,
  type Page,
  type PageEvents,
  PageInbox,
} from './page-inbox';
import { isTrustedWindow } from './trusted-window';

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

// What offering a place needs of the system.
export interface OfferingSystem {
  setUserActivity(type: string, place: AppleHandoffPlace): void;
  invalidateCurrentActivity(): void;
  isWindowFocused(): boolean;
  onWindowFocus(listener: () => void): void;
}

export interface OfferedPlace {
  // The place the App's page shows now, or `null` for none.
  report: (place: AppleHandoffPlace | null) => void;
  // The page that reported it is gone.
  withdraw: () => void;
}

/*
 * The place the App's one window offers to the person's other Apple Devices. macOS offers the current activity of
 * the app in front, so a place is made current only while the window is focused, and again each time it is.
 */
export function followOfferedPlace(system: OfferingSystem): OfferedPlace {
  let offered: AppleHandoffPlace | null = null;

  const makeCurrent = (): void => {
    if (offered && system.isWindowFocused())
      system.setUserActivity(appleHandoffActivityType, offered);
  };

  const report = (place: AppleHandoffPlace | null): void => {
    offered = place;

    if (place) makeCurrent();
    else system.invalidateCurrentActivity();
  };

  system.onWindowFocus(makeCurrent);

  return { report, withdraw: (): void => report(null) };
}

/*
 * The offer goes with the page that made it. `did-navigate` says a new document replaced it; a navigation that only
 * started can still be cancelled, which leaves that page and its offer.
 */
export function followOfferingPage(page: Page, withdraw: () => void): void {
  page.on('did-navigate', withdraw);
  page.on('destroyed', withdraw);
}

// What a page sends is read here; anything that is not a place offers nothing.
const OfferedByPage = z
  .object({ version: z.literal(1), serverId: z.string(), path: z.string() })
  .nullable()
  .catch(null);

// What the main process needs of the system for Apple Handoff.
export interface AppleHandoffSystem extends PageEvents, OfferingSystem {
  // What a page sends as the place it shows, as unread as an activity's user info.
  onOffer(
    listener: (
      event: Parameters<typeof isTrustedWindow>[0],
      sent: AppleHandoffUserInfo,
    ) => void,
  ): void;
  send(channel: string, userInfo: AppleHandoffUserInfo): void;
  onContinueActivity(listener: ContinueActivityListener): void;
}

/*
 * Opens a place continued by Apple Handoff in the running App, or in the one the activity started, and offers the
 * place the App's page shows.
 */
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

  const offered = followOfferedPlace(system);

  system.onOffer((event, sent): void => {
    if (isTrustedWindow(event, windowOrigin))
      offered.report(OfferedByPage.parse(sent));
  });
  system.onPageCreated((page): void =>
    followOfferingPage(page, offered.withdraw),
  );
}
