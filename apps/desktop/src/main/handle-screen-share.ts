import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';
import { type HelperProcess, screenShareHelper } from './screen-share';
import { isTrustedWindow } from './trusted-window';

// The packaged App carries the helper in its Resources; a development run builds it into `.native` (forge.config.mts).
const helperPath = (): string =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'argo-screen-share')
    : path.join(app.getAppPath(), '.native', 'argo-screen-share');

function launchHelper(): HelperProcess {
  const child = spawn(helperPath(), [], { stdio: ['pipe', 'pipe', 'ignore'] });

  return {
    send: (line) => child.stdin.write(`${line}\n`),
    end: () => child.stdin.end(),
    onLine: (listener) =>
      createInterface({ input: child.stdout }).on('line', listener),
    // A helper that cannot start reports an error and no exit.
    onExit: (listener) => {
      child.once('exit', listener);
      child.once('error', listener);
    },
  };
}

const tellStopped = (): void => {
  for (const window of BrowserWindow.getAllWindows())
    window.webContents.send('screen-share:stopped');
};

function answerPage(windowOrigin: string): void {
  const share = screenShareHelper(launchHelper, tellStopped);

  ipcMain.handle('screen-share:pick', (event) =>
    isTrustedWindow(event, windowOrigin) ? share.pick() : 'declined',
  );
  ipcMain.handle('screen-share:frame', (event) =>
    isTrustedWindow(event, windowOrigin) ? share.frame() : null,
  );
  ipcMain.on('screen-share:stop', (event) => {
    if (isTrustedWindow(event, windowOrigin)) share.stop();
  });
  // A locked screen ends the share; quitting ends the helper with the App.
  powerMonitor.on('lock-screen', () => {
    share.stop();
    tellStopped();
  });
  app.on('will-quit', share.stop);
}

// Only macOS has Apple's content sharing picker, so only there can the page share the screen.
export const handleScreenShare = (windowOrigin: string): void => {
  if (process.platform === 'darwin') answerPage(windowOrigin);
};
