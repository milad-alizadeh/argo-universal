import { afterEach, describe, expect, it } from 'vitest';
import {
  fixtureOf,
  request,
  signedIn,
  type GptLiveFixture,
} from '#mocks/gpt-live-setup';
import type { ConversationStartRequest } from '../../provider';

let fixture: GptLiveFixture | undefined;

afterEach(async () => {
  await fixture?.close();
  fixture = undefined;
});

// The session the fake service was asked to create the call with.
const createdSession = (): object | undefined =>
  fixture?.endpoint.created.at(0)?.session;

const custom = 'Call me Sam.';

// What the voice was told when its call was created.
async function instructionsSent(
  setup: Partial<ConversationStartRequest>,
): Promise<string> {
  fixture = await fixtureOf([signedIn('t1')], ['t1']);
  await fixture.start({ ...request, ...setup });

  return fixture.endpoint.created.at(0)?.session.instructions ?? '';
}

describe('What a GPT-Live call is told', () => {
  it("puts Argo's own instructions first, then the person's", async () => {
    const told = await instructionsSent({ instructions: custom });

    expect(told).toMatch(/^Your name is Argo\./);

    const order = [told.indexOf('Hand the person'), told.indexOf(custom)];

    expect(told).not.toContain(request.briefing);
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('tells the voice never to read the briefing out again', async () => {
    const told = await instructionsSent({});

    expect(told).toMatch(/briefing[^.]*already heard or read all of it/i);
    expect(told).toMatch(
      /never read the briefing out again[^.]*reconnects after a drop/i,
    );
  });

  it('tells the voice to stay silent through a pause mid-sentence', async () => {
    const told = await instructionsSent({});

    expect(told).toMatch(/pause mid-sentence[^.]*stay silent/i);
    expect(told).toMatch(/never fill a pause[^.]*"mm-hmm"/i);
    expect(told).toMatch(
      /hand a request over only once the person has finished/i,
    );
  });

  it('tells the voice to hand a "stop" over as it was said', async () => {
    const told = await instructionsSent({});

    expect(told).toMatch(/"stop"[^.]*exactly/i);
  });

  it('hands an answer in an Agent-led interview back to the Agent, even when it is short', async () => {
    const told = await instructionsSent({});

    expect(told).toMatch(
      /(?:Agent's question|interview with the Agent)[^.]*hand[^.]*"yes" or "okay"/i,
    );
    expect(told).toMatch(
      /wait for the Agent's next question and say it aloud/i,
    );
  });

  it('hands over goodbye and distinguishes ending the call from pausing the interview', async () => {
    const told = await instructionsSent({});

    expect(told).toMatch(/hand over[^.]*end the Conversation[^.]*goodbye/i);
    expect(told).toMatch(
      /hand over[^.]*pause or wait[^.]*Conversation stays open/i,
    );
  });

  it('turns the filler off and seeds the briefing before the opening note', async () => {
    await instructionsSent({ filler: false, opening: 'Greet me as Sam.' });

    expect(fixture?.endpoint.created.at(0)?.session).toMatchObject({
      delegation: { type: 'client', ack_filler: false },
      initial_items: [
        {
          type: 'message',
          role: 'developer',
          content: [{ type: 'input_text', text: request.briefing }],
        },
        {
          type: 'message',
          role: 'developer',
          content: [{ type: 'input_text', text: 'Greet me as Sam.' }],
        },
      ],
    });
  });

  it('seeds only the briefing when there is no opening note', async () => {
    await instructionsSent({ filler: true });

    const session = createdSession();

    expect(session).toMatchObject({
      delegation: { type: 'client', ack_filler: true },
      initial_items: [
        {
          type: 'message',
          role: 'developer',
          content: [{ type: 'input_text', text: request.briefing }],
        },
      ],
    });
  });

  it('adds nothing for instructions the person did not give', async () => {
    const told = await instructionsSent({});

    expect(told).not.toMatch(/speak:|instructions:/i);
  });
});
