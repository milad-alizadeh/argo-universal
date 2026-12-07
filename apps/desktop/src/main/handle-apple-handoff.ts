import { app, BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { connectAppleHandoff } from './apple-handoff';
import { pageEvents, sendToWindow } from './handle-page-inbox';

// Electron types an activity's user info, and a page's message, as anything; one that is no dictionary reads as empty.
const UserInfo = z.looseObject({}).catch({});

export function handleAppleHandoff(
  windowOrigin: string,
  showWindow: () => void,
): void {
  connectAppleHandoff(
    {
      ...pageEvents,
      send: sendToWindow,
      onOffer: (listener): void => {
        ipcMain.on('apple-handoff:offer', (event, place): void =>
          listener(event, UserInfo.parse(place)),
        );
      },
      setUserActivity: (type, place): void => app.setUserActivity(type, place),
      invalidateCurrentActivity: (): void => app.invalidateCurrentActivity(),
      isWindowFocused: (): boolean => BrowserWindow.getFocusedWindow() !== null,
      onWindowFocus: (listener): void => {
        app.on('browser-window-focus', listener);
      },
      onContinueActivity: (listener): void => {
        app.on('continue-activity', (event, type, userInfo): void =>
          listener(event, type, UserInfo.parse(userInfo)),
        );
      },
    },
    { windowOrigin, showWindow },
  );
}
