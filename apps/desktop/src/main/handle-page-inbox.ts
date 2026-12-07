import { app, BrowserWindow, ipcMain } from 'electron';
import { followPage, type PageInbox } from './page-inbox';
import { isTrustedWindow } from './trusted-window';

export const sendToWindow = <Item>(channel: string, item: Item): void => {
  BrowserWindow.getAllWindows()[0]?.webContents.send(channel, item);
};

// The page asks on `ready` once it listens, and a reload stops it until it asks again.
export function listenWhenPageAsks(
  inbox: Pick<PageInbox<never>, 'listen' | 'stopListening'>,
  ready: string,
  windowOrigin: string,
): void {
  ipcMain.on(ready, (event): void => {
    if (isTrustedWindow(event, windowOrigin)) inbox.listen();
  });
  app.on('browser-window-created', (_event, window): void =>
    followPage(window.webContents, inbox),
  );
}
