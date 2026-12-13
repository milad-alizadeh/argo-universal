/// <reference lib="dom" />

import type {
  DesktopAlertResult,
  DesktopBridge,
  ScreenSharePick,
  TextSizeKey,
} from '@repo/contracts';
import type { ScreenCaptureAnswer } from '@repo/contracts/operations';
import type {
  ChartPreviewAnswer,
  ChartPreviewDraft,
} from '@repo/contracts/operations/chart';
import { productCompatibility } from '@repo/contracts/product-identity';
/*
 * See the Electron documentation for details on how to use preload scripts:
 * https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
 */
import {
  contextBridge,
  ipcRenderer,
  webFrame,
  type IpcRendererEvent,
} from 'electron';
import { appleHandoffBridge } from './apple-handoff';
import { pairingChannel } from './pairing-channel';
import { bindSidebarGlass } from './sidebar-glass';

if (process.argv.includes('--native-sidebar-glass')) {
  window.addEventListener('DOMContentLoaded', bindSidebarGlass);
}

// Page zoom resizes the CSS viewport, while native traffic lights keep their size.
function reportBandHeight(): void {
  const style = getComputedStyle(document.documentElement);

  const pixels = (name: string): number =>
    Number.parseFloat(style.getPropertyValue(name));

  // The title bar's band, where the panes start, so the window buttons centre with its buttons.
  ipcRenderer.send(
    'window:band-height',
    pixels('--spacing-frame-top') + pixels('--spacing-frame-title-bar'),
  );
}

if (process.platform === 'darwin') {
  window.addEventListener('load', reportBandHeight);
  window.addEventListener('resize', reportBandHeight);
}

// Main passes the Server URL in additionalArguments; a sandboxed preload can read only process.argv.
const serverUrlPrefix = '--server-url=';

const serverUrl =
  process.argv
    .find((argument): boolean => argument.startsWith(serverUrlPrefix))
    ?.slice(serverUrlPrefix.length) ?? null;

// Only macOS has SF Symbols to draw; elsewhere the page falls back to Material Symbols.
const symbols: DesktopBridge['symbols'] =
  process.platform === 'darwin'
    ? {
        render: (request) => ipcRenderer.invoke('symbol:render', request),
      }
    : undefined;

// Main reports each minimize and restore; a reload asks for the current state once.
let minimized = false;

const minimizedListeners = new Set<(minimized: boolean) => void>();

const setMinimized = (next: boolean): void => {
  if (next === minimized) return;

  minimized = next;

  for (const listener of minimizedListeners) listener(next);
};

ipcRenderer.on('window:minimized', (_event, next: boolean): void =>
  setMinimized(next),
);

ipcRenderer
  .invoke('window:minimized')
  .then((next: boolean): void => setMinimized(next))
  // The Storybook window has no handler; it is never minimized to the App.
  .catch((): void => undefined);

// Main sends each Screen link the system opens; the first listener tells main the page can take the ones held.
const linkListeners = new Set<(link: string) => void>();

ipcRenderer.on('links:open', (_event, link: string): void => {
  for (const listener of linkListeners) listener(link);
});

// ADR-0002 permits native sharing of text and URLs alongside window controls and system symbols.
const desktopBridge = {
  serverUrl,
  pairing: pairingChannel,
  chooseProjectFolder:
    process.platform === 'darwin'
      ? (): Promise<string | null> =>
          ipcRenderer.invoke('project:choose-folder')
      : undefined,
  share:
    process.platform === 'darwin'
      ? (content): Promise<void> => ipcRenderer.invoke('share:open', content)
      : undefined,
  retryServer: (): void => ipcRenderer.send('server:retry'),
  window: {
    getZoomFactor: (): number => webFrame.getZoomFactor(),
    show: (): void => ipcRenderer.send('window:show'),
    minimize: (): void => ipcRenderer.send('window:minimize'),
    maximize: (): void => ipcRenderer.send('window:maximize'),
    close: (): void => ipcRenderer.send('window:close'),
    setBackgroundColor: (color): void =>
      ipcRenderer.send('window:background', color),
    isMinimized: (): boolean => minimized,
    onMinimizedChange: (listener): (() => void) => {
      minimizedListeners.add(listener);

      return (): void => {
        minimizedListeners.delete(listener);
      };
    },
  },
  openNotificationSettings:
    process.platform === 'darwin'
      ? (): void => ipcRenderer.send('notifications:open-system-settings')
      : undefined,
  notifications: {
    show: (alert): Promise<DesktopAlertResult> =>
      ipcRenderer.invoke('notifications:show', alert),
    onClick: (listener): (() => void) => {
      const clicked = (_event: IpcRendererEvent, id: string): void => {
        listener(id);
      };

      ipcRenderer.on('notifications:click', clicked);

      return (): void => {
        ipcRenderer.removeListener('notifications:click', clicked);
      };
    },
  },
  setSessionBadge:
    process.platform === 'darwin'
      ? (attention): void => ipcRenderer.send('badge:sessions', attention)
      : undefined,
  links: {
    onOpen: (listener): (() => void) => {
      linkListeners.add(listener);
      ipcRenderer.send('links:ready');

      return (): void => {
        linkListeners.delete(listener);
      };
    },
  },
  textSize: {
    onKey: (listener): (() => void) => {
      const forward = (_event: IpcRendererEvent, key: TextSizeKey): void =>
        listener(key);

      ipcRenderer.on('text-size:key', forward);

      return (): void => {
        ipcRenderer.off('text-size:key', forward);
      };
    },
  },
  appleHandoff:
    process.platform === 'darwin' ? appleHandoffBridge(ipcRenderer) : undefined,
  screenShare:
    process.platform === 'darwin'
      ? {
          pick: (): Promise<ScreenSharePick> =>
            ipcRenderer.invoke('screen-share:pick'),
          frame: (): Promise<string | null> =>
            ipcRenderer.invoke('screen-share:frame'),
          stop: (): void => ipcRenderer.send('screen-share:stop'),
          onStopped: (listener): (() => void) => {
            const stopped = (): void => listener();
            ipcRenderer.on('screen-share:stopped', stopped);

            return (): void => {
              ipcRenderer.off('screen-share:stopped', stopped);
            };
          },
        }
      : undefined,
  chartPreview: {
    capture: (draft: ChartPreviewDraft): Promise<ChartPreviewAnswer> =>
      ipcRenderer.invoke('chart:preview', draft),
  },
  screen: {
    capture: (): Promise<ScreenCaptureAnswer> =>
      ipcRenderer.invoke('screen:capture'),
    setEnabled: (enabled: boolean): void =>
      ipcRenderer.send('screen:enabled', enabled),
  },
  symbols,
} satisfies DesktopBridge;

contextBridge.exposeInMainWorld(
  productCompatibility.desktopBridge,
  desktopBridge,
);
