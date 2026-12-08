import type {
  ScreenCaptureAnswer,
  ScreenSightStreamEvent,
} from '@repo/contracts/operations';
import {
  currentPluginSurface,
  type PluginSurface,
} from '@repo/contracts/plugins/kit';
import { afterEach, expect, it } from 'vitest';
import type { RpcConnection } from '../rpc';
import type { ScreenNotice } from './notices';
import { ScreenSight } from './screen-sight';

const frame = {
  status: 'captured',
  image: { mimeType: 'image/jpeg', data: 'c2hhcmVk' },
  source: 'shared_screen',
} as const satisfies ScreenCaptureAnswer;

const window = {
  status: 'captured',
  image: { mimeType: 'image/jpeg', data: 'd2luZG93' },
  source: 'argo_window',
} as const satisfies ScreenCaptureAnswer;

const agent = { kind: 'agent', sessionId: 'session-a' } as const;

const closers: AbortController[] = [];

afterEach(() => {
  for (const closer of closers.splice(0)) closer.abort();
});

interface FakeApp {
  connection: RpcConnection;
  asked: number;
}

interface AppOptions {
  // A Paired Device's ID; the Server Device's own App when absent.
  deviceId?: string;
  platform: PluginSurface['platform'];
  answer: ScreenCaptureAnswer;
}

// An App Connection that listens for capture requests and answers each with `answer`.
function connect(
  sight: ScreenSight,
  { deviceId, platform, answer }: AppOptions,
): FakeApp {
  const closer = new AbortController();
  closers.push(closer);

  const connection: RpcConnection = {
    id: `${platform}-${deviceId ?? 'server'}`,
    signal: closer.signal,
    surface: currentPluginSurface(platform),
    identity:
      deviceId === undefined
        ? { serverDevice: true }
        : { serverDevice: false, deviceId },
  };

  const app = { connection, asked: 0 };

  void (async (): Promise<void> => {
    for await (const event of sight.requests(connection)) answerTo(event);
  })();

  function answerTo(event: ScreenSightStreamEvent): void {
    if (event.type !== 'capture') return;
    app.asked++;
    sight.answer(connection, { requestId: event.requestId, answer });
  }

  return app;
}

const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

it('shows a Session the screen its person shares, with no Device named', async () => {
  const sight = new ScreenSight();
  const desktop = connect(sight, { platform: 'desktop', answer: window });

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });

  expect(await sight.capture(agent)).toEqual(frame);
  expect(desktop.asked).toBe(0);
});

it('keeps another Session on the Server’s desktop', async () => {
  const sight = new ScreenSight();
  const desktop = connect(sight, { platform: 'desktop', answer: window });

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'android',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-b' });

  expect(await sight.capture(agent)).toEqual(window);
  expect(phone.asked).toBe(0);
  expect(desktop.asked).toBe(1);
});

it('forgets a share once it stops or its Connection closes', async () => {
  const sight = new ScreenSight();

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });
  sight.share(phone.connection, { sessionId: null });

  expect(await sight.capture(agent)).toEqual({ status: 'not_opened' });
  expect(phone.asked).toBe(0);
});

it('asks a Paired Mac only while it shares its screen', async () => {
  const sight = new ScreenSight();

  const mac = connect(sight, {
    deviceId: 'mac',
    platform: 'desktop',
    answer: frame,
  });

  await settled();

  expect(await sight.capture(agent, 'mac')).toMatchObject({
    status: 'not_available',
  });

  expect(mac.asked).toBe(0);

  sight.share(mac.connection, { sessionId: 'session-a' });

  expect(await sight.capture(agent, 'mac')).toEqual(frame);
  expect(await sight.capture(agent)).toEqual(frame);
});

it('tells the Feed the Agent saw the shared screen', async () => {
  const notices: ScreenNotice[] = [];
  const sight = new ScreenSight((_, notice) => notices.push(notice));

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });

  await sight.capture(agent);

  expect(notices).toEqual([
    {
      title: 'Screen captured',
      description: 'The Agent looked at a picture of your shared screen.',
    },
  ]);
});

it('refuses a share from a browser tab, which cannot be asked', async () => {
  const sight = new ScreenSight();
  const tab = connect(sight, { platform: 'web', answer: frame });
  await settled();

  sight.share(tab.connection, { sessionId: 'session-a' });

  expect(await sight.capture(agent)).toEqual({ status: 'not_opened' });
  expect(tab.asked).toBe(0);
});

it('never shows another Session the share, even when it names the Device', async () => {
  const sight = new ScreenSight();

  const mac = connect(sight, {
    deviceId: 'mac',
    platform: 'desktop',
    answer: frame,
  });

  await settled();

  sight.share(mac.connection, { sessionId: 'session-b' });

  expect(await sight.capture(agent, 'mac')).toMatchObject({
    status: 'not_available',
  });
  expect(mac.asked).toBe(0);
});

it('tells the Feed and the Agent why a share stopped without the person, instead of showing the desktop', async () => {
  const notices: ScreenNotice[] = [];
  const sight = new ScreenSight((_, notice) => notices.push(notice));

  const desktop = connect(sight, {
    platform: 'desktop',
    answer: { ...window, source: undefined },
  });

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });
  sight.share(phone.connection, {
    sessionId: null,
    ended: { cause: 'system', detail: 'The stream was stopped by the system' },
  });

  expect(notices).toEqual([
    {
      title: 'Screen sharing stopped',
      description:
        'Your screen share stopped: the system ended it: The stream was stopped by the system.',
    },
  ]);

  expect(await sight.capture(agent)).toEqual({
    status: 'not_available',
    reason:
      'The person’s screen share stopped: the system ended it: The stream was stopped by the system. No picture was taken. Ask the person to share their screen again from the Composer’s plus menu.',
  });
  expect(desktop.asked).toBe(0);

  // Said once; after that the Agent sees the desktop again, named as such.
  expect(await sight.capture(agent)).toEqual({ ...window, source: 'desktop' });
  expect(desktop.asked).toBe(1);
});

it('says nothing when the person stops the share', async () => {
  const notices: ScreenNotice[] = [];
  const sight = new ScreenSight((_, notice) => notices.push(notice));
  connect(sight, {
    platform: 'desktop',
    answer: { ...window, source: undefined },
  });

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });
  sight.share(phone.connection, {
    sessionId: null,
    ended: { cause: 'person' },
  });

  expect(notices).toEqual([]);
  expect(await sight.capture(agent)).toMatchObject({
    status: 'captured',
    source: 'desktop',
  });
});

it('tells the Agent to try again while the sharing Device is away, and nothing once it is back', async () => {
  const sight = new ScreenSight();
  const desktop = connect(sight, { platform: 'desktop', answer: window });

  const phone = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();

  sight.share(phone.connection, { sessionId: 'session-a' });
  closers[1]?.abort();

  expect(await sight.capture(agent)).toMatchObject({
    status: 'not_available',
    reason: expect.stringContaining('not connected to the Server now'),
  });
  expect(desktop.asked).toBe(0);

  const back = connect(sight, {
    deviceId: 'phone',
    platform: 'ios',
    answer: frame,
  });

  await settled();
  sight.share(back.connection, { sessionId: 'session-a' });

  expect(await sight.capture(agent)).toEqual(frame);
});
