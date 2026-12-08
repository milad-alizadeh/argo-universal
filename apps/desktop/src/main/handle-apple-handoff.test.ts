import { EventEmitter } from 'node:events';
import type { AppleHandoffPlace, AppleHandoffUserInfo } from '@repo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { appleHandoffBridge } from '../preload/apple-handoff';
import { handleAppleHandoff } from './handle-apple-handoff';

const appOrigin = 'app://app';

const place: AppleHandoffPlace = {
  version: 1,
  serverId: 'server-id',
  path: '/scheduled',
};

interface Wired {
  bridge: ReturnType<typeof appleHandoffBridge>;
  heard: AppleHandoffUserInfo[];
  hear: (userInfo: AppleHandoffUserInfo) => void;
  arrive: () => void;
  // The user info macOS was given as the current activity, or `null` when it was cleared.
  told: unknown[];
  // The App's window is made, focused and closed.
  openAndCloseWindow: () => void;
}

// The main process and the preload joined as Electron joins them: a message reaches only its channel's listeners.
function wired({
  pageOrigin = appOrigin,
  platform = 'darwin',
}: { pageOrigin?: string; platform?: NodeJS.Platform } = {}): Wired {
  const app = new EventEmitter();
  const ipcMain = new EventEmitter();
  const system = new EventEmitter();
  const renderer = new EventEmitter();
  const heard: AppleHandoffUserInfo[] = [];
  const told: unknown[] = [];

  handleAppleHandoff(
    {
      platform,
      app: Object.assign(app, {
        setUserActivity: (_type: string, userInfo: AppleHandoffPlace) =>
          void told.push(userInfo),
        invalidateCurrentActivity: () => void told.push(null),
      }),
      ipcMain,
      windows: { getFocusedWindow: () => ({}) },
      pageEvents: {
        onMessage: (channel, listener) => void ipcMain.on(channel, listener),
        onPageCreated: (listener) => void system.on('page-created', listener),
      },
      send: (channel, userInfo) => void renderer.emit(channel, {}, userInfo),
    },
    { windowOrigin: appOrigin, showWindow: vi.fn<() => void>() },
  );

  const bridge = appleHandoffBridge({
    on: (channel, listener) => void renderer.on(channel, listener),
    send: (channel, value) =>
      void ipcMain.emit(
        channel,
        { senderFrame: { origin: pageOrigin } },
        value,
      ),
  });

  return {
    bridge,
    told,
    heard,
    hear: (userInfo) => void heard.push(userInfo),
    arrive: () =>
      void app.emit(
        'continue-activity',
        { preventDefault: vi.fn<() => void>() },
        'dev.argo.app.place',
        place,
      ),
    openAndCloseWindow: () => {
      const page = new EventEmitter();
      system.emit('page-created', page);
      app.emit('browser-window-focus');
      page.emit('destroyed');
    },
  };
}

describe('Apple Handoff between the main process and the page', () => {
  it('gives the page an activity that arrived before it listened', () => {
    const { bridge, heard, hear, arrive } = wired();

    arrive();
    bridge.onContinue(hear);

    expect(heard).toEqual([place]);
  });

  it('gives nothing to a page of another origin', () => {
    const { bridge, heard, hear, arrive } = wired({
      pageOrigin: 'https://example.com',
    });

    arrive();
    bridge.onContinue(hear);

    expect(heard).toEqual([]);
  });

  it('keeps an activity that arrives while the page has stopped listening', () => {
    const { bridge, heard, hear, arrive } = wired();
    bridge.onContinue(vi.fn<() => void>())();

    arrive();
    bridge.onContinue(hear);

    expect(heard).toEqual([place]);
  });

  it('makes the place the page offers the current activity', () => {
    const { bridge, told } = wired();

    bridge.offer(place);

    expect(told).toEqual([place]);
  });

  it('clears the activity when the page offers nothing', () => {
    const { bridge, told } = wired();
    bridge.offer(place);

    bridge.offer(null);

    expect(told).toEqual([place, null]);
  });

  it('takes no offer from a page of another origin', () => {
    const { bridge, told } = wired({ pageOrigin: 'https://example.com' });

    bridge.offer(place);

    expect(told).toEqual([]);
  });

  it('takes no offer that is not a place', () => {
    const { bridge, told } = wired();

    // What a page sends is checked at the main process's edge, whatever its types say.
    bridge.offer(JSON.parse('{"path":"/scheduled"}'));

    expect(told).toEqual([null]);
  });

  // Only macOS has user activities; Electron has no such functions to call anywhere else.
  it.each(['linux', 'win32'] as const)(
    'touches no user activity on %s',
    (platform) => {
      const { bridge, told, openAndCloseWindow } = wired({ platform });

      bridge.offer(place);
      bridge.offer(null);
      openAndCloseWindow();

      expect(told).toEqual([]);
    },
  );
});
