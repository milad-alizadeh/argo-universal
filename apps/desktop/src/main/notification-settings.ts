import { ipcMain, shell } from 'electron';
import { isTrustedWindow } from './trusted-window';

const notificationsPane =
  'x-apple.systempreferences:com.apple.Notifications-Settings.extension';

export function handleNotificationSettings(windowOrigin: string): void {
  if (process.platform !== 'darwin') return;

  ipcMain.on('notifications:open-system-settings', (event): void => {
    if (
      !isTrustedWindow(event, windowOrigin) ||
      event.senderFrame !== event.sender.mainFrame
    )
      return;

    void shell.openExternal(notificationsPane).catch((error: Error) => {
      console.error('Could not open Notification settings', error);
    });
  });
}
