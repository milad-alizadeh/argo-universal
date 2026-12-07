import type { AppleHandoffPlace, AppleHandoffUserInfo } from '@repo/contracts';
import type { IpcMainEvent } from 'electron';
import { z } from 'zod';
import { connectAppleHandoff } from './apple-handoff';
import type { PageEvents } from './page-inbox';

// Electron types an activity's user info, and a page's message, as anything; one that is no dictionary reads as empty.
const UserInfo = z.looseObject({}).catch({});

// What Electron hands over, before it is read.
type FromElectron = Parameters<typeof UserInfo.parse>[0];

// The parts of Electron this uses, handed in so a test can stand in for them.
export interface AppleHandoffElectron {
  platform: NodeJS.Platform;
  app: {
    on(
      event: 'continue-activity',
      listener: (
        event: { preventDefault(): void },
        type: string,
        userInfo: FromElectron,
      ) => void,
    ): void;
    on(event: 'browser-window-focus', listener: () => void): void;
    setUserActivity(type: string, place: AppleHandoffPlace): void;
    invalidateCurrentActivity(): void;
  };
  ipcMain: {
    on(
      channel: string,
      listener: (
        event: Pick<IpcMainEvent, 'senderFrame'>,
        sent: FromElectron,
      ) => void,
    ): void;
  };
  windows: { getFocusedWindow(): object | null };
  pageEvents: PageEvents;
  send: (channel: string, userInfo: AppleHandoffUserInfo) => void;
}

// Only macOS has user activities, and Electron has the functions for them nowhere else.
export function handleAppleHandoff(
  { platform, app, ipcMain, windows, pageEvents, send }: AppleHandoffElectron,
  options: { windowOrigin: string; showWindow: () => void },
): void {
  if (platform !== 'darwin') return;

  connectAppleHandoff(
    {
      ...pageEvents,
      send,
      onContinueActivity: (listener): void => {
        app.on('continue-activity', (event, type, userInfo): void =>
          listener(event, type, UserInfo.parse(userInfo)),
        );
      },
      onOffer: (listener): void => {
        ipcMain.on('apple-handoff:offer', (event, sent): void =>
          listener(event, UserInfo.parse(sent)),
        );
      },
      setUserActivity: (type, place): void => app.setUserActivity(type, place),
      invalidateCurrentActivity: (): void => app.invalidateCurrentActivity(),
      isWindowFocused: (): boolean => windows.getFocusedWindow() !== null,
      onWindowFocus: (listener): void => {
        app.on('browser-window-focus', listener);
      },
    },
    options,
  );
}
