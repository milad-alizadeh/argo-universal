import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActor } from 'xstate';
import { modelMachine, voiceModelInput } from '#mocks/conversation-model';
import { providerEvent } from './conversation-types';

describe('a long Conversation with pauses, turns, speech, and brief reconnects', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays connected for 12+ minutes without cutting off across pauses, typed Turns, speech, and brief drops', () => {
    const fiveMinutesMs = 5 * 60 * 1000;
    let elapsedMs = 0;

    const appConnection = new AbortController();

    const actor = createActor(modelMachine, {
      input: {
        ...voiceModelInput(),
        idleMs: fiveMinutesMs,
      },
    }).start();

    const advance = (ms: number): void => {
      vi.advanceTimersByTime(ms);
      elapsedMs += ms;
      const snapshot = actor.getSnapshot();
      expect(snapshot.context.ended).toBeNull();
      expect(snapshot.context.call?.conversationId).toBe('long-call-1');
    };

    actor.send({
      type: 'call.start',
      conversationId: 'long-call-1',
      sessionId: 'session-1',
      offer: 'v=0',
      connection: appConnection.signal,
    });
    actor.send({ type: 'call.answered', answer: 'v=0 answer', canLook: false });
    actor.send(providerEvent({ type: 'status', status: 'connected' }));

    // 0s -> 180s: quiet thinking pause (3 min < 5 min idle)
    advance(180_000);

    // 180s -> 490s: typed Turn runs for 5m10s (> 5m idle) without any voice transcript
    actor.send({ type: 'session.turn', running: true });
    advance(310_000);
    actor.send({ type: 'session.turn', running: false });

    // 490s -> 670s: 3m pause after typed Turn ends (resets idle from Turn end)
    advance(180_000);

    // 670s -> 700s: person starts speaking before transcript lands
    actor.send(providerEvent({ type: 'person.speaking', speaking: true }));
    advance(30_000);
    actor.send(providerEvent({ type: 'person.speaking', speaking: false }));
    actor.send(
      providerEvent({
        type: 'person.transcript',
        id: 'p1',
        text: 'Keep going',
        final: true,
      }),
    );

    // 700s -> 725s: brief provider reconnect + voice speaking
    actor.send(providerEvent({ type: 'status', status: 'disconnected' }));
    advance(5_000);
    actor.send(providerEvent({ type: 'status', status: 'connected' }));
    actor.send(providerEvent({ type: 'speaking', speaking: true }));
    advance(20_000);
    actor.send(providerEvent({ type: 'speaking', speaking: false }));

    expect(elapsedMs).toBeGreaterThanOrEqual(12 * 60 * 1000);
    expect(actor.getSnapshot().context.ended).toBeNull();

    actor.stop();
  });
});
