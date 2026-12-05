import { app, ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import { reportUnrecognised } from './report-unrecognised';
import { isTrustedWindow } from './trusted-window';

const PairedAttention = z.int().nonnegative();

// The Own Server stays connected in the desktop host when the window closes.
// Only the App window holds the authenticated Connections to paired Servers.
export function handleDockBadge(
  windowOrigin: string,
): (attention: number) => void {
  const dock = app.dock;
  if (!dock) return () => {};

  let ownAttention = 0;
  let pairedAttention = 0;
  let renderer: WebContents | undefined;
  const watched = new WeakSet<WebContents>();

  const refresh = (): void => {
    const attention = ownAttention + pairedAttention;
    dock.setBadge(attention > 0 ? String(attention) : '');
  };

  const watchRenderer = (sender: WebContents): void => {
    if (watched.has(sender)) return;
    watched.add(sender);

    const forget = (): void => {
      if (renderer !== sender) return;
      renderer = undefined;
      pairedAttention = 0;
      refresh();
    };

    sender.on('render-process-gone', forget);
    sender.once('destroyed', forget);
  };

  ipcMain.on('badge:paired-sessions', (event, input: unknown): void => {
    if (
      !isTrustedWindow(event, windowOrigin) ||
      event.senderFrame !== event.sender.mainFrame
    )
      return;

    const attention = PairedAttention.safeParse(input);
    if (!attention.success) {
      reportUnrecognised('paired Session badge', attention.error);

      return;
    }

    watchRenderer(event.sender);
    renderer = event.sender;
    pairedAttention = attention.data;
    refresh();
  });

  return (attention) => {
    ownAttention = attention;
    refresh();
  };
}
