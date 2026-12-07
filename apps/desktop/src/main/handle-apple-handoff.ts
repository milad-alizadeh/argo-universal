import { app } from 'electron';
import { followContinuedActivities } from './apple-handoff';
import { listenWhenPageAsks, sendToWindow } from './handle-page-inbox';
import { PageInbox } from './page-inbox';

// Opens a place continued by Apple Handoff in the running App, or in the one the activity started.
export function handleAppleHandoff(
  windowOrigin: string,
  showWindow: () => void,
): void {
  const inbox = new PageInbox<unknown>((userInfo): void =>
    sendToWindow('apple-handoff:continue', userInfo),
  );

  listenWhenPageAsks(inbox, 'apple-handoff:ready', windowOrigin);
  followContinuedActivities(app, { inbox, showWindow });
}
