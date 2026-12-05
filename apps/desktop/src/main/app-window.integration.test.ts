import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { createWindow } from './app-window';

const desktop = vi.hoisted(() => {
  function newWindow() {
    let close: () => void = () => {};
    const loadURL = vi.fn(async (url: string) => {
      location = url;
    });
    let location = '';

    return {
      loadURL,
      navigate: (url: string) => {
        location = url;
      },
      close: () => close(),
      on: (event: string, listener: () => void) => {
        if (event === 'close') close = listener;
      },
      getNormalBounds: () => ({ x: 0, y: 0, width: 1400, height: 900 }),
      isMaximized: () => false,
      webContents: {
        getURL: () => location,
        on: vi.fn(),
        ipc: { on: vi.fn() },
        setWindowOpenHandler: vi.fn(),
      },
    };
  }

  const windows: ReturnType<typeof newWindow>[] = [];

  return { userData: '', newWindow, windows };
});

vi.mock('electron', () => ({
  app: { getPath: () => desktop.userData },
  BrowserWindow: function () {
    const window = desktop.newWindow();
    desktop.windows.push(window);
    return window;
  },
  screen: {
    getPrimaryDisplay: () => ({
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    }),
    getDisplayMatching: () => ({
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    }),
  },
}));

afterEach(() => {
  rmSync(desktop.userData, { recursive: true, force: true });
  desktop.windows.length = 0;
});

it.each([
  {
    name: 'Paired Session',
    location: 'app://app/sessions/paired-session?server=paired-server%2Bkey%3D',
    initialUrl:
      'app://app/sessions/paired-session?server=paired-server%2Bkey%3D',
  },
  {
    name: 'Own Session',
    location: 'app://app/sessions/own-session?server=server-device',
    initialUrl: 'app://app/sessions/own-session?server=server-device',
  },
  {
    name: 'new Session draft',
    location: 'app://app/sessions/new?server=server-device&draft=private',
    initialUrl: 'app://app/',
  },
  {
    name: 'foreign URL',
    location:
      'https://other.example/sessions/paired-session?server=paired-server',
    initialUrl: 'app://app/',
  },
])(
  'starts Expo Router at $initialUrl after quitting on $name',
  ({ location, initialUrl }) => {
    desktop.userData = mkdtempSync(join(tmpdir(), 'argo-window-relaunch-'));
    const options = {
      origin: 'app://app',
      developmentUrl: undefined,
      background: false,
    };
    const ownServer = 'ws://127.0.0.1:7337';
    createWindow(ownServer, options);
    const [original] = desktop.windows;
    assert(original);
    original.navigate(location);
    original.close();
    desktop.windows.length = 0;

    createWindow(ownServer, options);

    const [reopened] = desktop.windows;
    assert(reopened);
    expect(reopened.loadURL).toHaveBeenCalledWith(initialUrl);
  },
);
