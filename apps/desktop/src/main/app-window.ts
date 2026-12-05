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
import { reportWindowMinimized } from './window-minimized';
import {
  readWindowState,
  saveWindowState,
  windowBounds,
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
  return new BrowserWindow({
    ...restoreBounds(saved),
    minWidth: 600,
    show: !options.background,
    ...windowChrome(),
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

function webPreferences(url: string, background: boolean): WebPreferences {
  return {
    backgroundThrottling: !background,
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    additionalArguments: [`--server-url=${url}`],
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

// Expo Router restores navigation from the initial URL on web. Persist only
// an open Session and its Server, since other routes can carry transient input.
function sessionRouteFromUrl(url: string, origin: string): string | undefined {
  const target = URL.parse(url, `${origin}/`);
  if (!target || originOf(target.href) !== origin) return undefined;

  const { pathname, searchParams } = target;
  const server = searchParams.get('server');
  if (
    !server ||
    !/^\/sessions\/[^/]+$/.test(pathname) ||
    pathname === '/sessions/new'
  )
    return undefined;

  return `${pathname}?${new URLSearchParams({ server })}`;
}

function saveOnClose(
  window: BrowserWindow,
  stateFile: string,
  origin: string,
): void {
  window.on('close', () => {
    saveWindowState(stateFile, {
      bounds: window.getNormalBounds(),
      maximized: window.isMaximized(),
      sessionRoute: sessionRouteFromUrl(window.webContents.getURL(), origin),
    });
  });
}

export function createWindow(url: string, options: WindowOptions): void {
  const stateFile = path.join(app.getPath('userData'), 'window-state.json');
  const saved = readWindowState(stateFile);
  const window = makeWindow(url, options, saved);

  restoreMaximized(window, saved);
  saveOnClose(window, stateFile, options.origin);
  reportWindowMinimized(window);
  alignTrafficLights(window);
  bindNavigation(window, options.origin);
  const startUrl = options.developmentUrl ?? `${appOrigin}/`;
  const route = sessionRouteFromUrl(saved?.sessionRoute ?? '', options.origin);
  void window.loadURL(route ? new URL(route, startUrl).href : startUrl);
}

function restoreMaximized(
  window: BrowserWindow,
  saved: WindowState | undefined,
): void {
  if (saved?.maximized) window.maximize();
}
