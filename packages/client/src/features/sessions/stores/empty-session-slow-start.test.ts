import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  type EmptySessionHarness,
  emptySessionHarness,
  failure,
  local,
  prompt,
  settle,
} from '../../../../mocks/sessions/empty-session-store.mocks';
import { startingSlowlyMs } from './empty-session-types';

let h: EmptySessionHarness;

beforeEach(() => {
  vi.useFakeTimers();
  h = emptySessionHarness();
  h.choose(local('agent-one'));
});

afterEach(() => {
  h.store.stop();
  vi.useRealTimers();
});

// The Server answers `session.new` only once the Agent has started and taken the first prompt, which a cold Agent can hold for minutes.
async function sendAndWaitPastTheDeadline(): Promise<void> {
  h.store.send(prompt);
  await vi.advanceTimersByTimeAsync(startingSlowlyMs);
}

const answer = async (index = 0): Promise<void> => {
  h.calls.open[index]?.call.resolve({ sessionId: `session-${index}` });
  await settle();
};

it('says the Session is still starting once Send has waited past the deadline, and offers to stop waiting', async () => {
  h.store.send(prompt);
  await vi.advanceTimersByTimeAsync(startingSlowlyMs - 1);
  expect(h.store.getState().startingSlowly).toBe(false);

  await vi.advanceTimersByTimeAsync(1);
  expect(h.store.getState()).toMatchObject({
    startingSlowly: true,
    pendingPrompt: true,
    opening: true,
  });
});

it('hands a slow start that succeeds to its Session page once, from one open', async () => {
  await sendAndWaitPastTheDeadline();
  await answer();
  h.store.feedShowsPrompt();

  expect(h.calls.open).toHaveLength(1);
  expect(h.calls.handOff).toEqual(['session-0']);
  expect(h.store.getState()).toMatchObject({
    startingSlowly: false,
    handedOff: true,
  });
});

it('gives the prompt back to the Composer when the reader stops waiting', async () => {
  await sendAndWaitPastTheDeadline();
  h.store.stopWaiting();

  expect(h.store.getState()).toMatchObject({
    startingSlowly: false,
    pendingPrompt: false,
    opening: false,
    handedOff: false,
  });
  expect(h.calls.clearDraft).toBe(0);
});

it('opens no second Session while the start the reader stopped waiting for may still succeed', async () => {
  await sendAndWaitPastTheDeadline();
  h.store.stopWaiting();
  h.store.send(prompt);

  expect(h.store.getState().canOpen).toBe(false);
  expect(h.calls.open).toHaveLength(1);
});

it('leaves a stopped start that succeeds later on the Server: no hand-off, and its prompt is not offered again', async () => {
  await sendAndWaitPastTheDeadline();
  h.store.stopWaiting();
  await answer();
  await vi.advanceTimersByTimeAsync(60_000);

  expect(h.calls.handOff).toEqual([]);
  expect(h.calls.forgetSentDraft).toBe(1);
  expect(h.store.getState()).toMatchObject({
    canOpen: true,
    handedOff: false,
    openSessionId: undefined,
  });
});

it('lets Send open again once a stopped start fails, without a failure callout', async () => {
  await sendAndWaitPastTheDeadline();
  h.store.stopWaiting();
  h.calls.open[0]?.call.reject(failure);
  await settle();

  expect(h.store.getState()).toMatchObject({
    canOpen: true,
    attempt: { status: 'idle' },
  });
  h.store.send(prompt);
  expect(h.calls.open).toHaveLength(2);
});

it('ignores a stop once the Session has opened', async () => {
  h.store.send(prompt);
  await answer();
  h.store.stopWaiting();
  h.store.feedShowsPrompt();

  expect(h.calls.handOff).toEqual(['session-0']);
});

// The hand-off goes to New Session's own page; once that page is gone nothing takes it, so it is not handed off.
it('does not count a hand-off that reached no page as handed off', async () => {
  h.calls.handOffLands = false;
  h.store.send(prompt);
  await answer();
  h.store.feedShowsPrompt();

  expect(h.store.getState().handedOff).toBe(false);
  expect(h.calls.clearDraft).toBe(0);
  expect(h.calls.forgetSentDraft).toBe(1);
});

it('keeps the deadline when the screen is shown again while Send waits', async () => {
  h.store.send(prompt);
  h.store.stop();
  h.store.start();
  await vi.advanceTimersByTimeAsync(startingSlowlyMs);

  expect(h.store.getState().startingSlowly).toBe(true);
});
