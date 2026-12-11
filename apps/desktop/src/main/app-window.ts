import path from 'node:path';
import {
  app,
  BrowserWindow,
  screen,
  shell,
  type WindowOpenHandlerResponse,
  type WebPreferences,
} from 'electron';
import { z } from 'zod';
import { appOrigin } from './app-protocol';
import {
  bindSidebarGlass,
  clearWindowBackground,
  loadSidebarGlass,
} from './sidebar-glass';
import { reportWindowMinimized } from './window-minimized';
import {
  readWindowState,
  trackWindowState,
  windowBounds,
  windowStartUrl,
  type WindowState,
} from './window-state';

type WindowOptions = {
  origin: string;
  developmentUrl: string | undefined;
  background: boolean;
};

export const originOf = (url: string): string => {
  const { protocol, host } = new URL(url);

  return `${protocol}//${host}`;
};

function restoreBounds(saved: WindowState | undefined): Electron.Rectangle {
  const display = saved
    ? screen.getDisplayMatching(saved.bounds)
    : screen.getPrimaryDisplay();

  return windowBounds(saved?.bounds, display.workArea);
}

function makeWindow(
  url: string,
  options: WindowOptions,
  saved: WindowState | undefined,
): BrowserWindow {
  const glass = loadSidebarGlass();

  const shellOptions = {
    ...restoreBounds(saved),
    minWidth: 600,
    ...windowChrome(),
  };

  if (glass) {
    const window = new BrowserWindow({
      ...shellOptions,
      show: false,
      transparent: true,
      backgroundColor: clearWindowBackground,
      webPreferences: webPreferences(url, options.background, true),
    });

    if (bindSidebarGlass(window, glass, options.origin)) {
      if (!options.background) window.show();

      return window;
    }

    window.destroy();
  }

  return new BrowserWindow({
    ...shellOptions,
    show: !options.background,
    webPreferences: webPreferences(url, options.background),
  });
}

const trafficLightPosition = { x: 20, y: 19 };

// Electron positions the top of the 14-point traffic lights.
const trafficLightRadius = 7;

const BandHeight = z.number().positive();

function windowChrome():
  | { titleBarStyle: 'hidden'; trafficLightPosition: { x: number; y: number } }
  | undefined {
  return process.platform === 'darwin'
    ? { titleBarStyle: 'hidden', trafficLightPosition }
    : undefined;
}

function alignTrafficLights(window: BrowserWindow): void {
  if (process.platform !== 'darwin') return;

  window.webContents.ipc.on('window:band-height', (event, input) => {
    if (event.senderFrame !== window.webContents.mainFrame) return;

    const height = BandHeight.safeParse(input);

    if (!height.success) return;

    const zoom = window.webContents.getZoomFactor();
    const center = Math.round((height.data / 2) * zoom);

    if (center > window.getContentBounds().height / 2) return;

    window.setWindowButtonPosition({
      x: trafficLightPosition.x,
      y: Math.max(0, center - trafficLightRadius),
    });
  });
}

function webPreferences(
  url: string,
  background: boolean,
  glass = false,
): WebPreferences {
  return {
    backgroundThrottling: !background,
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    additionalArguments: [
      `--server-url=${url}`,
      ...(glass ? ['--native-sidebar-glass'] : []),
    ],
  };
}

function openBrowserLink(target: string): void {
  if (!URL.canParse(target)) return;
  const { protocol } = new URL(target);

  if (!isBrowserProtocol(protocol)) return;
  void shell.openExternal(target).catch((error: Error) => {
    console.error('Could not open browser link', error);
  });
}

function isBrowserProtocol(protocol: string): boolean {
  return protocol === 'https:' || protocol === 'http:';
}

function bindNavigation(window: BrowserWindow, origin: string): void {
  window.webContents.on('will-navigate', (event, target): void => {
    if (originOf(target) === origin) return;
    event.preventDefault();
    openBrowserLink(target);
  });
  window.webContents.setWindowOpenHandler(
    ({ url }): WindowOpenHandlerResponse => {
      openBrowserLink(url);

      return { action: 'deny' };
    },
  );
}

export function createWindow(url: string, options: WindowOptions): void {
  const stateFile = path.join(app.getPath('userData'), 'window-state.json');
  const saved = readWindowState(stateFile);
  const window = makeWindow(url, options, saved);

  // Page zoom is gone (ADR-0026), but Chromium keeps a zoom an earlier build set for this origin; clear it so panels keep their widths.
  window.webContents.setZoomLevel(0);
  restoreMaximized(window, saved);
  trackWindowState(window, stateFile, options.origin);
  reportWindowMinimized(window);
  alignTrafficLights(window);
  bindNavigation(window, options.origin);
  void window.loadURL(
    windowStartUrl(options.developmentUrl ?? `${appOrigin}/`, saved),
  );
}

function restoreMaximized(
  window: BrowserWindow,
  saved: WindowState | undefined,
): void {
  if (saved?.maximized) window.maximize();
}
