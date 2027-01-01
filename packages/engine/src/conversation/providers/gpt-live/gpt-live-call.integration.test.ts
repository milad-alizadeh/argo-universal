import { afterEach, describe, expect, it } from 'vitest';
import {
  delegationCreated,
  delegationItem,
  personMoreWords,
  personSaid,
  personTurnDone,
  personTurnGrows,
  personTurnId,
  personTurnOpens,
  personWords,
  sessionStarted,
  usageUpdated,
  voiceMoreWords,
  voiceSaid,
  voiceTurnDone,
  voiceTurnGrows,
  voiceTurnId,
  voiceTurnOpens,
  voiceWords,
} from '#mocks/gpt-live-frames';
import { heard, startedCall, type GptLiveFixture } from '#mocks/gpt-live-setup';
import type { ConversationProviderEvent } from '../../provider';

let fixture: GptLiveFixture | undefined;

afterEach(async () => {
  await fixture?.close();
  fixture = undefined;
});

type Listening = {
  send: (...frames: string[]) => void;
  sendAudio: (frame: string) => void;
  events: ConversationProviderEvent[];
};

// A started call, with everything it reports from now on.
async function listening(): Promise<Listening> {
  const started = await startedCall();
  fixture = started;
  const { endpoint } = started;

  return {
    send: (...frames) => {
      for (const frame of frames) endpoint.send(frame);
    },
    sendAudio: (frame) => endpoint.sendAudio(Buffer.from(frame)),
    events: heard(started.call),
  };
}

// A call already connected, with everything it reports after that.
async function running(): Promise<Listening> {
  const call = await listening();
  call.send(sessionStarted);
  await expect.poll(() => call.events.length).toBe(1);
  call.events.length = 0;

  return call;
}

const person = (id: string, text: string, final: boolean) =>
  ({ type: 'person.transcript', id, text, final }) as const;

const voice = (id: string, text: string, final: boolean) =>
  ({ type: 'voice.transcript', id, text, final }) as const;

const typesOf = (events: ConversationProviderEvent[]): string[] =>
  events.map(({ type }) => type);

describe('GPT-Live call events', () => {
  it('reports the call connected', async () => {
    const { send, events } = await listening();

    send(sessionStarted);

    await expect
      .poll(() => events)
      .toEqual([{ type: 'status', status: 'connected' }]);
  });

  it('reports the person’s words as they come, then the whole utterance when their turn is done', async () => {
    const { send, events } = await running();

    send(
      personWords,
      personTurnOpens,
      personMoreWords,
      personTurnGrows,
      personTurnDone,
    );

    await expect.poll(() => events.length).toBe(6);
    expect(events).toEqual([
      person(personTurnId, 'Hi, please', false),
      { type: 'person.speaking', speaking: true },
      person(personTurnId, 'Hi, please list', false),
      person(personTurnId, personSaid, true),
      { type: 'person.speaking', speaking: false },
      { type: 'person.turn.completed', id: personTurnId, text: personSaid },
    ]);
  });

  it('reports the voice speaking and its words, then what it said when its turn is done', async () => {
    const { send, events } = await running();

    send(voiceWords, voiceMoreWords, voiceTurnOpens, voiceTurnGrows);
    send(voiceTurnDone);

    await expect
      .poll(() => events)
      .toEqual([
        voice(voiceTurnId, 'Okay', false),
        { type: 'speaking', speaking: true },
        voice(voiceTurnId, 'Okay,', false),
        voice(voiceTurnId, voiceSaid, true),
        { type: 'voice.turn.completed', id: voiceTurnId },
        { type: 'speaking', speaking: false },
      ]);
  });

  it('shows no words before their turn opens, and none after it is done', async () => {
    const { send, events } = await running();

    send(personWords, personTurnDone, personMoreWords, personTurnGrows);
    await expect.poll(() => events.length).toBe(2);

    expect(events).toEqual([
      person(personTurnId, personSaid, true),
      { type: 'person.turn.completed', id: personTurnId, text: personSaid },
    ]);
  });

  it("reports work the voice hands over under its delegation item, naming the person's turn it heard", async () => {
    const { send, events } = await running();

    send(personTurnOpens, personTurnDone, delegationCreated);

    await expect
      .poll(() => events.at(-1))
      .toEqual({
        type: 'work.requested',
        requestId: delegationItem,
        text: personSaid,
        turnId: personTurnId,
      });
  });

  it('drops audio frames unread, even one whose bytes read as an event, and usage that counts no tokens', async () => {
    const { send, sendAudio, events } = await running();

    sendAudio(sessionStarted);
    sendAudio(delegationCreated);
    send(usageUpdated, delegationCreated);

    await expect.poll(() => typesOf(events)).toEqual(['work.requested']);
  });

  it('reports the provider closing the call', async () => {
    const { send, events } = await listening();

    send('{"type":"session.closed"}');

    await expect
      .poll(() => events)
      .toEqual([
        { type: 'trail', note: 'session.closed {}', closure: true },
        {
          type: 'closed',
          reason: 'ended',
          why: 'GPT-Live ended the call without saying why.',
        },
      ]);
  });
});
