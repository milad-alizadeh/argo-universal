import { app, BrowserWindow, ipcMain } from 'electron';
import type { PageEvents } from './page-inbox';

export const sendToWindow = <Item>(channel: string, item: Item): void => {
  BrowserWindow.getAllWindows()[0]?.webContents.send(channel, item);
};

export const pageEvents: PageEvents = {
  onMessage: (channel, listener): void => {
    ipcMain.on(channel, listener);
  },
  onPageCreated: (listener): void => {
    app.on('browser-window-created', (_event, window): void =>
      listener(window.webContents),
    );
  },
};
