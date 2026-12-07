import type { AppleHandoffUserInfo } from '@repo/contracts';
import { app } from 'electron';
import { z } from 'zod';
import { followContinuedActivities } from './apple-handoff';
import { listenWhenPageAsks, sendToWindow } from './handle-page-inbox';
import { PageInbox } from './page-inbox';

// Electron types an activity's user info as anything; one that is no dictionary reads as an empty one.
const UserInfo = z.looseObject({}).catch({});

// Opens a place continued by Apple Handoff in the running App, or in the one the activity started.
export function handleAppleHandoff(
  windowOrigin: string,
  showWindow: () => void,
): void {
  const inbox = new PageInbox<AppleHandoffUserInfo>((userInfo): void =>
    sendToWindow('apple-handoff:continue', userInfo),
  );

  listenWhenPageAsks(inbox, 'apple-handoff:ready', windowOrigin);
  followContinuedActivities(
    (listener): void => {
      app.on('continue-activity', (event, type, userInfo): void =>
        listener(event, type, UserInfo.parse(userInfo)),
      );
    },
    { inbox, showWindow },
  );
}
