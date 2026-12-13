import type { DesktopAlert, DesktopAlertResult } from '@repo/contracts';
import { BrowserWindow, ipcMain, Notification } from 'electron';
import { z } from 'zod';
import { showSystemAlert } from './system-alert';
import { isTrustedWindow } from './trusted-window';
import { showWindow } from './window-show';

const titleLimit = 256;

const bodyLimit = 1024;

const AlertInput = z.strictObject({
  id: z.string().min(1).max(titleLimit),
  title: z.string().max(titleLimit),
  body: z.string().max(bodyLimit),
  silent: z.boolean(),
});

// Electron drops a Notification's events once it is garbage collected, so each alert is held until clicked or replaced.
const held = new Map<string, Notification>();

// A newer alert with the same id, such as the next ending of one Session, replaces the one still shown.
const createNotification = (alert: DesktopAlert): Notification => {
  const notification = new Notification({
    title: alert.title,
    body: alert.body,
    silent: alert.silent,
  });

  held.get(alert.id)?.close();
  held.set(alert.id, notification);

  return notification;
};

export function handleNotificationAlerts(windowOrigin: string): void {
  ipcMain.handle(
    'notifications:show',
    async (event, input): Promise<DesktopAlertResult> => {
      if (!isTrustedWindow(event, windowOrigin))
        return { shown: false, reason: 'Untrusted window' };

      const alert = AlertInput.safeParse(input).data;

      if (!alert) return { shown: false, reason: 'Malformed alert' };

      if (!Notification.isSupported())
        return { shown: false, reason: 'This system shows no notifications' };

      const sender = event.sender;

      return showSystemAlert({
        alert,
        create: createNotification,
        clicked: (): void => {
          held.delete(alert.id);
          const window = BrowserWindow.fromWebContents(sender);

          if (window) showWindow(window);

          if (!sender.isDestroyed())
            sender.send('notifications:click', alert.id);
        },
        log: (line): void => console.error(line),
      });
    },
  );
}
