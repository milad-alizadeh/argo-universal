import { EventEmitter } from 'node:events';
import type { AppleHandoffUserInfo } from '@repo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { appleHandoffBridge } from '../preload/apple-handoff';
import { connectAppleHandoff } from './apple-handoff';

const appOrigin = 'app://app';

const place = { version: 1, serverId: 'server-id', path: '/scheduled' };

interface Wired {
  bridge: ReturnType<typeof appleHandoffBridge>;
  heard: AppleHandoffUserInfo[];
  hear: (userInfo: AppleHandoffUserInfo) => void;
  arrive: () => void;
}

// The main process and the preload joined as Electron joins them: a message reaches only its channel's listeners.
function wired(pageOrigin = appOrigin): Wired {
  const system = new EventEmitter();
  const main = new EventEmitter();
  const page = new EventEmitter();
  const heard: AppleHandoffUserInfo[] = [];

  connectAppleHandoff(
    {
      onMessage: (channel, listener) => void main.on(channel, listener),
      onPageCreated: (listener) => void system.on('page-created', listener),
      send: (channel, userInfo) => void page.emit(channel, {}, userInfo),
      onContinueActivity: (listener) =>
        void system.on('continue-activity', listener),
    },
    { windowOrigin: appOrigin, showWindow: vi.fn<() => void>() },
  );

  const bridge = appleHandoffBridge({
    on: (channel, listener) => void page.on(channel, listener),
    send: (channel) =>
      void main.emit(channel, { senderFrame: { origin: pageOrigin } }),
  });

  return {
    bridge,
    heard,
    hear: (userInfo) => void heard.push(userInfo),
    arrive: () =>
      void system.emit(
        'continue-activity',
        { preventDefault: vi.fn<() => void>() },
        'dev.argo.app.place',
        place,
      ),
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
    const { bridge, heard, hear, arrive } = wired('https://example.com');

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
});
