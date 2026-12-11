import type { VoiceOption } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { grokVoicesReason } from './grok-reasons';
import {
  fallbackGrokVoices,
  fetchGrokVoices,
  grokLanguageHint,
  grokVoiceOf,
  grokVoicesOf,
  type GrokVoiceList,
} from './grok-voices';

const key = 'test-api-key';

const exampleIds = ['eve', 'ara', 'rex', 'sal', 'leo'];

const messageOf = async (response: Promise<Response>): Promise<string> => {
  try {
    await fetchGrokVoices(key, () => response);

    return 'did not throw';
  } catch (caught) {
    return caught instanceof Error ? caught.message : 'not an error';
  }
};

describe('Grok voices from the endpoint', () => {
  it('reads voice_id and name, and ignores the rest of the row', async () => {
    let seen: { url: string; authorization: string } | undefined;

    const voices = await fetchGrokVoices(key, (url, init) => {
      seen = { url, authorization: init.headers.authorization };

      return Promise.resolve(
        Response.json({
          voices: [{ voice_id: 'orion', name: 'Orion', language: 'en' }],
        }),
      );
    });

    expect(seen).toEqual({
      url: 'https://api.x.ai/v1/tts/voices',
      authorization: `Bearer ${key}`,
    });
    expect(voices).toEqual([{ id: 'orion', label: 'Orion' }]);
  });

  it('keeps an empty list empty', async () => {
    const voices = await fetchGrokVoices(key, () =>
      Promise.resolve(Response.json({ voices: [] })),
    );

    expect(voices).toEqual([]);
  });

  it('refuses a failed list without repeating the key', async () => {
    const refused = await messageOf(
      Promise.resolve(new Response(key, { status: 401 })),
    );

    const malformed = await messageOf(
      Promise.resolve(Response.json({ voices: [{ voice_id: 'x' }] })),
    );

    const down = await messageOf(Promise.reject(new Error(`down ${key}`)));

    expect(refused).toBe(grokVoicesReason);
    expect(malformed).toBe(grokVoicesReason);
    expect(down).toBe(grokVoicesReason);
    expect(refused).not.toContain(key);
    expect(down).not.toContain(key);
  });
});

describe('the five names without a key', () => {
  it('does not ask the reader for a missing or blank key', async () => {
    let reads = 0;

    const read: GrokVoiceList = () => {
      reads += 1;

      return Promise.resolve([]);
    };

    const missing = await grokVoicesOf(undefined, read);
    const blank = await grokVoicesOf('   ', read);

    expect(missing.map((voice) => voice.id)).toEqual(exampleIds);
    expect(blank.map((voice) => voice.id)).toEqual(exampleIds);
    expect(missing[0]?.description).toBe('Energetic, upbeat');
    expect(reads).toBe(0);
  });

  it('asks the reader with the trimmed key', async () => {
    let seen = '';

    const read: GrokVoiceList = (asked) => {
      seen = asked;

      return Promise.resolve([{ id: 'orion', label: 'Orion' }]);
    };

    const voices = await grokVoicesOf(`  ${key}  `, read);

    expect(seen).toBe(key);
    expect(voices).toEqual([{ id: 'orion', label: 'Orion' }]);
  });

  it('speaks Eve when the stored id has left the catalog', () => {
    const catalog: readonly VoiceOption[] = [{ id: 'orion', label: 'Orion' }];

    expect(grokVoiceOf('orion', catalog)).toBe('orion');
    expect(grokVoiceOf('leo', catalog)).toBe('eve');
    expect(grokVoiceOf(null, fallbackGrokVoices())).toBe('eve');
    expect(grokVoiceOf(undefined, catalog)).toBe('eve');
  });
});

describe('a language hint', () => {
  it('keeps a code xAI documents and drops the rest', () => {
    expect(grokLanguageHint('fr')).toBe('fr');
    expect(grokLanguageHint('zh')).toBe('zh');
    expect(grokLanguageHint('es-MX')).toBe('es-MX');
    expect(grokLanguageHint('pt-BR')).toBe('pt-BR');
    expect(grokLanguageHint('ar-EG')).toBe('ar-EG');
    expect(grokLanguageHint('es')).toBeUndefined();
    expect(grokLanguageHint('pt')).toBeUndefined();
    expect(grokLanguageHint('ar')).toBeUndefined();
    expect(grokLanguageHint('nl')).toBeUndefined();
    expect(grokLanguageHint('auto')).toBeUndefined();
    expect(grokLanguageHint('ES-MX')).toBeUndefined();
  });
});
