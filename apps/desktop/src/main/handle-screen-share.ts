import { BrowserWindow, powerMonitor, type Session } from 'electron';
import {
  answerScreenShareRequests,
  type ScreenSharePort,
} from './screen-share';

const electronPort = (appSession: Session): ScreenSharePort => ({
  onFallbackRequest: (listener) =>
    appSession.setDisplayMediaRequestHandler(
      (_request, answer) => listener(() => answer({})),
      { useSystemPicker: true },
    ),
  onLock: (listener) => powerMonitor.on('lock-screen', listener),
  tellLocked: () => {
    for (const window of BrowserWindow.getAllWindows())
      window.webContents.send('screen-share:locked');
  },
});

// The App's own session: only macOS has the system picker, so only there can the page share the screen.
export const answerAppScreenShareRequests = (appSession: Session): void => {
  if (process.platform === 'darwin')
    answerScreenShareRequests(electronPort(appSession));
};
