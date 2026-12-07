import { app } from 'electron';
import { z } from 'zod';
import { connectAppleHandoff } from './apple-handoff';
import { pageEvents, sendToWindow } from './handle-page-inbox';

// Electron types an activity's user info as anything; one that is no dictionary reads as an empty one.
const UserInfo = z.looseObject({}).catch({});

export function handleAppleHandoff(
  windowOrigin: string,
  showWindow: () => void,
): void {
  connectAppleHandoff(
    {
      ...pageEvents,
      send: sendToWindow,
      onContinueActivity: (listener): void => {
        app.on('continue-activity', (event, type, userInfo): void =>
          listener(event, type, UserInfo.parse(userInfo)),
        );
      },
    },
    { windowOrigin, showWindow },
  );
}
