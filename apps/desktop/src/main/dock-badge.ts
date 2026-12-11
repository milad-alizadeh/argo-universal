import { app, ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import { createDockBadgeState } from './dock-badge-state';
import { reportUnrecognised } from './report-unrecognised';
import { isTrustedWindow } from './trusted-window';

const SessionAttention = z.int().nonnegative();

/*
 * The Own Server stays connected in the desktop host when the window closes.
 * The App window holds the authenticated Connections to paired Servers.
 */
export function handleDockBadge(
  windowOrigin: string,
): (attention: number) => void {
  const dock = app.dock;

  if (!dock) return () => {};

  const badge = createDockBadgeState((text) => dock.setBadge(text));
  let renderer: WebContents | undefined;
  const watched = new WeakSet<WebContents>();

  const watchRenderer = (sender: WebContents): void => {
    if (watched.has(sender)) return;
    watched.add(sender);

    const forget = (): void => {
      if (renderer !== sender) return;
      renderer = undefined;
      badge.rendererGone();
    };

    sender.on('render-process-gone', forget);
    sender.once('destroyed', forget);
  };

  ipcMain.on('badge:sessions', (event, input): void => {
    if (
      !isTrustedWindow(event, windowOrigin) ||
      event.senderFrame !== event.sender.mainFrame
    )
      return;

    const attention = SessionAttention.safeParse(input);

    if (!attention.success) {
      reportUnrecognised('Session badge', attention.error);

      return;
    }

    watchRenderer(event.sender);
    renderer = event.sender;
    badge.renderer(attention.data);
  });

  return badge.own;
}
