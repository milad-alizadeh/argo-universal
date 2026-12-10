import { describe, expect, it } from 'vitest';
import { eventsOf } from './grok-events';
import { grokErrorWhy } from './grok-reasons';

const secret = 'test-api-key';

const turn = 'turn-1';

const said = 'hello there';

describe('Grok voice events', () => {
  it('maps transcripts, speech and one ask_agent call', () => {
    expect(
      eventsOf({
        type: 'conversation.item.input_audio_transcription.updated',
        item_id: turn,
        transcript: said,
      }),
    ).toEqual([
      {
        type: 'person.transcript',
        id: turn,
        text: said,
        final: false,
      },
    ]);
    expect(
      eventsOf({
        type: 'conversation.item.input_audio_transcription.completed',
        item_id: turn,
        transcript: said,
      }).map((event) => event.type),
    ).toEqual(['person.transcript', 'person.turn.completed']);
    expect(
      eventsOf({
        type: 'response.function_call_arguments.done',
        name: 'ask_agent',
        call_id: 'call-1',
        item_id: turn,
        arguments: JSON.stringify({ request: 'continue' }),
      }),
    ).toEqual([
      {
        type: 'work.requested',
        requestId: 'call-1',
        text: 'continue',
        turnId: turn,
      },
    ]);
  });

  it('keeps a vendor error, and the secret, out of the reason', () => {
    const events = eventsOf({
      type: 'error',
      arguments: `leaked ${secret}`,
    });

    expect(events).toEqual([
      { type: 'closed', reason: 'error', why: grokErrorWhy },
    ]);
    expect(JSON.stringify(events)).not.toContain(secret);
  });

  it('reports connected once session.updated arrives', () => {
    expect(eventsOf({ type: 'session.updated' })).toEqual([
      { type: 'status', status: 'connected' },
    ]);
  });

  it('ignores a tool this provider did not offer', () => {
    expect(
      eventsOf({
        type: 'response.function_call_arguments.done',
        name: 'web_search',
        call_id: 'call-2',
        arguments: '{}',
      }),
    ).toEqual([]);
  });
});
