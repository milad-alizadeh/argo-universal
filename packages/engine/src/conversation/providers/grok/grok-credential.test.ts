import { describe, expect, it } from 'vitest';
import { credentialOf, type GrokSignIn } from './grok-credential';
import { grokSignInReason } from './grok-reasons';

const signIn: GrokSignIn = () => ({
  present: true,
  token: 'test-sign-in-token',
});

describe('a Grok voice credential', () => {
  it('uses a non-empty API key and does not read the sign-in', async () => {
    let reads = 0;

    const credential = await credentialOf(
      { XAI_API_KEY: ' test-api-key ' },
      () => {
        reads += 1;

        return signIn();
      },
    );

    expect(credential).toEqual({ present: true, token: 'test-api-key' });
    expect(reads).toBe(0);
  });

  it('falls back to the sign-in when the key is missing or blank', async () => {
    expect(await credentialOf({}, signIn)).toEqual({
      present: true,
      token: 'test-sign-in-token',
    });
    expect((await credentialOf({ XAI_API_KEY: '   ' }, signIn)).present).toBe(
      true,
    );
    expect(
      await credentialOf({}, () => ({
        present: false,
        reason: grokSignInReason,
      })),
    ).toEqual({ present: false, reason: grokSignInReason });
  });
});
