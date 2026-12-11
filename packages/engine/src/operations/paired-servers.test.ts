import type { PairedServerEvent } from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { currentPluginSurface } from '@repo/contracts/plugins/kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RpcConnection } from '../rpc';
import { serverDeviceIdentity } from '../rpc/identity';
import { PairedServerRelay } from './paired-servers';

const read = {
  type: 'run',
  server: 'server-1',
  operation: { id: 'session.list', params: {}, caller: 'user' },
} as const;

const write = {
  type: 'run',
  server: 'server-1',
  operation: { id: 'session.new', params: {}, caller: 'user' },
} as const;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

interface DesktopApp {
  connection: RpcConnection;
  drop: () => void;
  events: PairedServerEvent[];
}

// The desktop App on the Server Device, as the relay sees it.
function desktopApp(): DesktopApp {
  const dropped = new AbortController();

  const connection: RpcConnection = {
    id: 'app',
    signal: dropped.signal,
    identity: serverDeviceIdentity,
    surface: currentPluginSurface('desktop'),
  };

  const events: PairedServerEvent[] = [];

  return { connection, drop: () => dropped.abort(), events };
}

function listening(relay: PairedServerRelay): DesktopApp {
  const app = desktopApp();
  const events = relay.listen(app.connection, app.connection.signal);

  const collect = async (): Promise<void> => {
    for await (const event of events) app.events.push(event);
  };

  void collect();

  return app;
}

// How a request ended: what it returned, or the message it was refused with.
const outcomeOf = (asked: Promise<Json>): Promise<Json> =>
  asked.catch((error: Error) => error.message);

const requestsOf = (events: PairedServerEvent[]): PairedServerEvent[] =>
  events.filter(({ type }) => type === 'request');

const notConnected =
  'Paired Server is unavailable: the Argo App on this Server’s Device is not connected to it';

it('says at once that no App is connected when none has been', async () => {
  const relay = new PairedServerRelay();

  await expect(relay.request(read)).rejects.toThrow(notConnected);
});

it('says the App is not connected when one left and did not return within the grace period', async () => {
  const relay = new PairedServerRelay();
  const gone = listening(relay);

  await vi.advanceTimersByTimeAsync(0);
  gone.drop();
  await vi.advanceTimersByTimeAsync(0);

  const outcome = outcomeOf(relay.request(read));

  await vi.advanceTimersByTimeAsync(10_000);
  await expect(outcome).resolves.toBe(notConnected);
});

it('waits for an App that reconnects, then delivers the request', async () => {
  const relay = new PairedServerRelay();
  const gone = listening(relay);

  await vi.advanceTimersByTimeAsync(0);
  gone.drop();
  await vi.advanceTimersByTimeAsync(0);
  const asked = relay.request(read);

  await vi.advanceTimersByTimeAsync(1_000);
  const app = listening(relay);

  await vi.advanceTimersByTimeAsync(0);
  const [event] = requestsOf(app.events);

  expect(event).toMatchObject({ type: 'request', request: read });

  if (event?.type !== 'request') throw new Error('No request arrived');

  relay.reply(app.connection, {
    requestId: event.requestId,
    answer: { ok: true, result: ['done'] },
  });

  await expect(asked).resolves.toEqual(['done']);
});

it('says the App did not answer in time when a busy Device lets the deadline pass', async () => {
  const relay = new PairedServerRelay();

  listening(relay);
  await vi.advanceTimersByTimeAsync(0);

  const outcome = outcomeOf(relay.request(read));

  await vi.advanceTimersByTimeAsync(41_000);
  await expect(outcome).resolves.toBe(
    'Paired Server is unavailable: the Argo App did not answer within 40 seconds; the Device may be busy',
  );
});

it('repeats a read once when the App drops mid-request and reconnects', async () => {
  const relay = new PairedServerRelay();
  const first = listening(relay);
  await vi.advanceTimersByTimeAsync(0);

  const asked = relay.request(read);

  await vi.advanceTimersByTimeAsync(0);
  first.drop();
  await vi.advanceTimersByTimeAsync(500);

  const second = listening(relay);

  await vi.advanceTimersByTimeAsync(0);
  const [event] = requestsOf(second.events);

  if (event?.type !== 'request') throw new Error('The read was not repeated');

  relay.reply(second.connection, {
    requestId: event.requestId,
    answer: { ok: true, result: ['listed'] },
  });

  await expect(asked).resolves.toEqual(['listed']);
});

it('does not repeat a write that may have run, and says so', async () => {
  const relay = new PairedServerRelay();
  const app = listening(relay);
  await vi.advanceTimersByTimeAsync(0);

  const outcome = outcomeOf(relay.request(write));

  await vi.advanceTimersByTimeAsync(0);
  app.drop();
  await vi.advanceTimersByTimeAsync(0);
  await expect(outcome).resolves.toBe(
    'Paired Server is unavailable: the Argo App’s connection dropped before it answered, so the Operation may or may not have run',
  );
});

it('does not wait when only a subscriber that is not the desktop App has left', async () => {
  const relay = new PairedServerRelay();
  const phone = new AbortController();

  const events = relay.listen(
    {
      id: 'phone',
      signal: phone.signal,
      identity: { serverDevice: false, deviceId: 'phone' },
      surface: currentPluginSurface('ios'),
    },
    phone.signal,
  );

  const drain = async (): Promise<void> => {
    for await (const event of events) expect(event).toBeDefined();
  };

  void drain();
  await vi.advanceTimersByTimeAsync(0);
  phone.abort();
  await vi.advanceTimersByTimeAsync(0);

  await expect(relay.request(read)).rejects.toThrow(notConnected);
});
