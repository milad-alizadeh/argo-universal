import type { ConversationDiagnostics } from '@repo/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { ConversationDiagnosticOutbox } from './conversation-diagnostic-outbox';

const networkPathKind = 'network-path' as const;

const cellularState = 'satisfied,cellular';

afterEach(() => vi.useRealTimers());

it('sends the original timestamps and Conversation IDs after a Connection returns', async () => {
  vi.useFakeTimers();
  let online = false;

  const send = vi
    .fn<(input: ConversationDiagnostics) => Promise<void>>()
    .mockImplementation(async () => {});

  const outbox = new ConversationDiagnosticOutbox(() => online, send);
  const path = { kind: networkPathKind, state: cellularState } as const;
  const ice = { kind: 'ice', state: 'connected' } as const;
  outbox.record('ended-call', path, 1);
  outbox.record('next-call', ice, 2);
  await vi.runAllTimersAsync();
  expect(send).not.toHaveBeenCalled();

  online = true;
  outbox.ready();
  await vi.runAllTimersAsync();
  expect(send.mock.calls).toEqual([
    [{ conversationId: 'ended-call', events: [{ at: 1, event: path }] }],
    [{ conversationId: 'next-call', events: [{ at: 2, event: ice }] }],
  ]);
});

it('retries pending events when the Connection returns before the old send rejects', async () => {
  vi.useFakeTimers();
  const firstSend = Promise.withResolvers<void>();

  const send = vi
    .fn<(input: ConversationDiagnostics) => Promise<void>>()
    .mockReturnValueOnce(firstSend.promise)
    .mockImplementationOnce(async () => {});

  const outbox = new ConversationDiagnosticOutbox(() => true, send);
  outbox.record('call', { kind: 'app-state', state: 'active' }, 1);
  await vi.runAllTimersAsync();
  outbox.ready();
  firstSend.reject(new Error('Old socket closed'));
  await vi.runAllTimersAsync();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
});

it('coalesces diagnostic bursts for 2 seconds before sending', async () => {
  vi.useFakeTimers();

  const send = vi
    .fn<(input: ConversationDiagnostics) => Promise<void>>()
    .mockImplementation(async () => {});

  const outbox = new ConversationDiagnosticOutbox(() => true, send);

  const ice = { kind: 'ice', state: 'connected' } as const;
  const peer = { kind: 'peer', state: 'connected' } as const;

  outbox.record('call', ice, 100);
  outbox.record('call', peer, 200);

  await vi.advanceTimersByTimeAsync(1_999);
  expect(send).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]).toEqual([
    {
      conversationId: 'call',
      events: [
        { at: 100, event: ice },
        { at: 200, event: peer },
      ],
    },
  ]);
});

it('drops consecutive duplicate network-path events', async () => {
  vi.useFakeTimers();

  const send = vi
    .fn<(input: ConversationDiagnostics) => Promise<void>>()
    .mockImplementation(async () => {});

  const outbox = new ConversationDiagnosticOutbox(() => true, send);

  const cellular = {
    kind: networkPathKind,
    state: cellularState,
  } as const;

  const wifi = { kind: networkPathKind, state: 'satisfied,wifi' } as const;

  outbox.record('call', cellular, 100);
  outbox.record('call', cellular, 200);
  outbox.record('call', cellular, 300);
  outbox.record('call', wifi, 400);

  await vi.runAllTimersAsync();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]).toEqual([
    {
      conversationId: 'call',
      events: [
        { at: 100, event: cellular },
        { at: 400, event: wifi },
      ],
    },
  ]);
});
