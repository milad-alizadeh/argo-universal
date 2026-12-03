import type { ConversationDiagnostics } from '@repo/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { ConversationDiagnosticOutbox } from './conversation-diagnostic-outbox';

afterEach(() => vi.useRealTimers());

it('sends the original timestamps and Conversation IDs after a Connection returns', async () => {
  vi.useFakeTimers();
  let online = false;

  const send = vi
    .fn<(input: ConversationDiagnostics) => Promise<void>>()
    .mockImplementation(async () => {});

  const outbox = new ConversationDiagnosticOutbox(() => online, send);
  const path = { kind: 'network-path', state: 'satisfied,cellular' } as const;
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
