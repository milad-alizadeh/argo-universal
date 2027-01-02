import { afterEach, describe, expect, it } from 'vitest';
import {
  fixtureOf,
  heard,
  request,
  signedIn,
  type GptLiveFixture,
} from '#mocks/gpt-live-setup';
import { codexAppServerAuth } from './codex-auth';
import { createGptLiveProvider } from './gpt-live-provider';

let fixture: GptLiveFixture | undefined;

afterEach(async () => {
  await fixture?.close();
  fixture = undefined;
});

async function setup(
  ...input: Parameters<typeof fixtureOf>
): Promise<GptLiveFixture> {
  fixture = await fixtureOf(...input);

  return fixture;
}

describe('GPT-Live provider starting a call', () => {
  it('creates a call with the token, the offer and the session, telling the voice its name is Argo, then joins the control link', async () => {
    const { endpoint, start } = await setup([signedIn('t1')], ['t1']);

    const call = await start(request);

    expect(call.answer).toBe('v=0 answer');
    expect(endpoint.created).toHaveLength(1);
    expect(endpoint.created.at(0)).toMatchObject({
      authorization: 'Bearer t1',
      alpha: 'quicksilver=v2',
      url: expect.stringContaining('intent=quicksilver&architecture=avas'),
      sdp: 'v=0 offer',
      session: {
        model: 'gpt-live-1.1-codex',
        instructions: expect.stringMatching(/^Your name is Argo\./),
        delegation: { type: 'client' },
      },
    });
    expect(endpoint.linkTokens).toEqual(['t1']);
    expect(endpoint.links).toHaveLength(1);
  });

  it('asks Codex for a new token once when the first is rejected', async () => {
    const { endpoint, auth, start } = await setup(
      [signedIn('stale'), signedIn('fresh')],
      ['fresh'],
    );

    const call = await start(request);

    expect(call.answer).toBe('v=0 answer');
    expect(auth.asked).toBe(2);
    expect(endpoint.created).toHaveLength(1);
    expect(endpoint.created.at(0)?.authorization).toBe('Bearer fresh');
  });

  it('fails the start when the second token is rejected too, asking no third time', async () => {
    const { auth, provider } = await setup(
      [signedIn('bad1'), signedIn('bad2')],
      ['good'],
    );

    await expect(provider.start(request)).rejects.toThrow(/rejected/i);
    expect(auth.asked).toBe(2);
  });

  it('joins the same call again with a new token when the control link rejects the first, creating no second call', async () => {
    const { endpoint, auth, start } = await setup(
      [signedIn('stale'), signedIn('fresh')],
      ['stale', 'fresh'],
      { linkAccepts: ['fresh'] },
    );

    await start(request);

    expect(endpoint.created).toHaveLength(1);
    expect(endpoint.linkTokens).toEqual(['stale', 'fresh']);
    expect(auth.asked).toBe(2);
  });

  it('asks Codex for a new token at most once in a start, even when the call and its link each reject one', async () => {
    const { auth, provider } = await setup(
      [signedIn('stale'), signedIn('fresh'), signedIn('third')],
      ['fresh'],
      { linkAccepts: ['third'] },
    );

    const events = heard(await provider.start(request));

    await expect
      .poll(() => events)
      .toEqual([
        {
          type: 'trail',
          note: 'first join refused: GPT-Live rejected the ChatGPT token.',
        },
        {
          type: 'closed',
          reason: 'error',
          why: 'GPT-Live rejected the ChatGPT token.',
        },
      ]);
    expect(auth.asked).toBe(2);
  });
});

// A ChatGPT token whose claims name the account, as the real ones do; never checked by the provider.
const tokenOfAccount = (accountId: string): string =>
  [
    'header',
    Buffer.from(
      JSON.stringify({
        'https://api.openai.com/auth': { chatgpt_account_id: accountId },
      }),
    ).toString('base64url'),
    'signature',
  ].join('.');

describe('GPT-Live voices, kept on the ChatGPT account as Codex desktop keeps them', () => {
  it("lists the account's voices for the App's language while the account's is auto, with each one's accent", async () => {
    const { provider, endpoint } = await setup([signedIn('t1')], ['t1']);
    endpoint.account.voices.set('en-GB', [
      {
        voice: 'vale',
        name: 'Vale',
        description: 'Bright and inquisitive',
        accent: 'British',
        preview_url: 'https://cdn.example.com/vale.wav',
      },
    ]);

    const listed = await provider.voices('en-GB');

    expect(listed).toEqual({
      voice: 'vale',
      language: 'auto',
      voices: [
        {
          id: 'vale',
          label: 'Vale',
          description: 'Bright and inquisitive',
          accent: 'British',
          previewUrl: 'https://cdn.example.com/vale.wav',
        },
      ],
    });
    expect(endpoint.account.requests.at(-1)?.query).toEqual({
      spoken_language: 'en-GB',
      voice_mode: 'wingman',
    });
  });

  it("lists the voices for the account's own language once one is chosen", async () => {
    const { provider, endpoint } = await setup([signedIn('t1')], ['t1']);
    endpoint.account.settings.voice_main_language = 'fr';

    expect((await provider.voices('en-GB')).language).toBe('fr');
    expect(endpoint.account.requests.at(-1)?.query.spoken_language).toBe('fr');
  });

  it('reads a language Codex desktop does not list as Auto-detect, listing voices for the App', async () => {
    const { provider, endpoint } = await setup([signedIn('t1')], ['t1']);
    endpoint.account.settings.voice_main_language = 'tlh';

    expect((await provider.voices('en-GB')).language).toBe('auto');
    expect(endpoint.account.requests.at(-1)?.query.spoken_language).toBe(
      'en-GB',
    );
  });

  it("shows the account's chosen voice under its realtime name, and keeps a choice under the account's name", async () => {
    const { provider, endpoint } = await setup([signedIn('t1')], ['t1']);
    endpoint.account.settings.voice_name = 'glimmer';

    const listed = await provider.voices('en-US');

    expect(listed.voice).toBe('sol');
    expect(listed.voices.map(({ id }) => id)).toEqual(['cove', 'sol']);

    await provider.chooseVoice('sol');

    expect(endpoint.account.settings.voice_name).toBe('glimmer');
    expect(endpoint.account.requests.at(-1)).toMatchObject({
      method: 'PATCH',
      path: '/backend-api/settings/account_user_setting',
      query: { feature: 'voice_name', value: 'glimmer' },
    });
  });

  it('keeps the language spoken on the account', async () => {
    const { provider, endpoint } = await setup([signedIn('t1')], ['t1']);

    await provider.chooseLanguage('en');

    expect(endpoint.account.settings.voice_main_language).toBe('en');
  });

  it("names the token's account, as Codex desktop does", async () => {
    const token = tokenOfAccount('acct_1');
    const { provider, endpoint } = await setup([signedIn(token)], [token]);

    await provider.voices('en-GB');

    expect(endpoint.account.requests.at(-1)?.accountId).toBe('acct_1');
  });

  it("creates the call with no voice, so the service speaks with the account's", async () => {
    const { endpoint, start } = await setup([signedIn('t1')], ['t1']);

    await start(request);

    expect(endpoint.created.at(0)?.session).not.toHaveProperty('audio');
  });
});

describe('GPT-Live provider availability', () => {
  it('is unusable, with the reason, when Codex is not signed in with ChatGPT', async () => {
    const reason = 'Sign in to Codex with ChatGPT';
    const { provider } = await setup([{ signedIn: false, reason }], []);

    expect(await provider.availability()).toEqual({ usable: false, reason });
    await expect(provider.start(request)).rejects.toThrow(reason);
  });

  it('is usable when Codex holds a ChatGPT token', async () => {
    const { provider } = await setup([signedIn('t1')], ['t1']);

    expect(await provider.availability()).toEqual({ usable: true });
  });

  it('is unusable, naming Codex, when Codex is not installed, and a start fails the same way', async () => {
    const provider = createGptLiveProvider({
      auth: codexAppServerAuth({
        program: () => {
          throw new Error('not found');
        },
      }),
    });

    expect(await provider.availability()).toEqual({
      usable: false,
      reason: expect.stringContaining('Install Codex'),
    });
    await expect(provider.start(request)).rejects.toThrow('Install Codex');
  });
});
