import { afterEach, describe, expect, it } from 'vitest';
import {
  delegationItem,
  sessionStarted,
  voiceTurnId,
  voiceTurnOpens,
} from '#mocks/gpt-live-frames';
import {
  fixtureOf,
  heard,
  request,
  signedIn,
  type GptLiveFixture,
} from '#mocks/gpt-live-setup';
import type { GptLiveCall } from './gpt-live-call';

let fixture: GptLiveFixture | undefined;

afterEach(async () => {
  await fixture?.close();
  fixture = undefined;
});

type Joining = GptLiveFixture & { call: GptLiveCall; join: () => void };

// A call the service answered, whose control link it has not let in yet.
async function joiningCall(
  ...input: Parameters<typeof fixtureOf>
): Promise<Joining> {
  const made = await fixtureOf(...input);
  fixture = made;
  const join = made.endpoint.holdLinks();
  const call = await made.provider.start(request);

  return { ...made, call, join };
}

const joining = (): Promise<Joining> => joiningCall([signedIn('t1')], ['t1']);

const connected = { type: 'status', status: 'connected' };

describe('GPT-Live call whose control link has not joined yet', () => {
  it('has the answer the App connects with before the link joins', async () => {
    const { endpoint, call, join } = await joining();

    expect(call.answer).toBe('v=0 answer');
    expect(endpoint.links).toHaveLength(0);

    join();
    await expect.poll(() => endpoint.links.length).toBe(1);
    call.end();
  });

  it('tells the voice everything said meanwhile, in order, once the link joins', async () => {
    const { endpoint, call, join } = await joining();

    call.tell('Topic', 'background');
    call.tell('Allow once or reject?', 'speak', 'live');
    call.reply(delegationItem, 'Done', 'speak');
    join();

    await expect
      .poll(() =>
        endpoint.received.flatMap((message) =>
          'content' in message ? message.content.map(({ text }) => text) : [],
        ),
      )
      .toEqual(['Topic', 'Allow once or reject?', 'Done']);
    call.end();
  });

  it('closes the call at the service when it ends before the link joins', async () => {
    const { endpoint, call, join } = await joining();
    const events = heard(call);

    call.end();
    join();

    await expect
      .poll(() => endpoint.received)
      .toEqual([{ type: 'session.close' }]);
    await expect.poll(() => endpoint.links.at(0)?.readyState).toBe(3);
    expect(events).toEqual([]);
  });

  it('hears what the service sends in the same moment the link joins', async () => {
    const { endpoint, call, join } = await joining();
    const events = heard(call);

    endpoint.onJoin = sessionStarted;
    join();

    await expect.poll(() => events).toEqual([connected]);
    call.end();
  });

  it('is connected once the link carries the running call, when its start came before the link', async () => {
    const { endpoint, call, join } = await joining();
    const events = heard(call);

    join();
    await expect.poll(() => endpoint.links.length).toBe(1);
    endpoint.sendAudio(Buffer.from([1, 2, 3]));
    endpoint.sendAudio(Buffer.from([4, 5, 6]));
    endpoint.send(voiceTurnOpens);

    await expect
      .poll(() => events)
      .toContainEqual(expect.objectContaining({ id: voiceTurnId }));
    expect(events.filter(({ type }) => type === 'status')).toEqual([connected]);
    expect(events.at(0)).toEqual(connected);
    call.end();
  });

  it('fails the call, saying why, when the service refuses the link', async () => {
    const { endpoint, call, join } = await joining();
    const events = heard(call);

    endpoint.callGone = true;
    join();

    await expect
      .poll(() => events)
      .toEqual([
        {
          type: 'closed',
          reason: 'error',
          why: 'GPT-Live no longer has the call (404)',
        },
      ]);
  });

  it('joins a lost link again with the token the first join renewed', async () => {
    const { endpoint, auth, call, join } = await joiningCall(
      [signedIn('stale'), signedIn('fresh')],
      ['stale', 'fresh'],
      { linkAccepts: ['fresh'] },
    );

    join();
    await expect.poll(() => endpoint.links.length).toBe(1);
    endpoint.dropLink();

    await expect.poll(() => endpoint.links.length).toBe(2);
    expect(endpoint.linkTokens).toEqual(['stale', 'fresh', 'fresh']);
    expect(auth.asked).toBe(2);
    call.end();
  });
});
