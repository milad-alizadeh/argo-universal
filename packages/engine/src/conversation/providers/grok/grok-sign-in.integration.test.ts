import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grokSignInReason, grokUnreadableReason } from './grok-reasons';
import { readGrokSignIn, readOrRefreshGrokSignIn } from './grok-sign-in';

const now = Date.parse('2026-12-09T00:00:00.000Z');

const futureExpiry = '2026-12-10T00:00:00.000Z';

const pastExpiry = '2020-01-01T00:00:00.000Z';

const expiredToken = 'expired-token';

const signInFolder = 'grok-sign-in-';

const authFile = 'auth.json';

const unusedRefresh = 'do-not-use';

const fileWith = <Body>(body: Body): string => {
  const file = join(mkdtempSync(join(tmpdir(), signInFolder)), authFile);

  writeFileSync(file, JSON.stringify(body));

  return file;
};

describe('the Grok Build sign-in', () => {
  it('reads the access token and leaves the file as it was', () => {
    const file = fileWith({
      'https://auth.x.ai::one': {
        key: 'test-sign-in-token',
        expires_at: futureExpiry,
        refresh_token: unusedRefresh,
      },
    });

    const before = readFileSync(file, 'utf8');

    const credential = readGrokSignIn(file, now);

    expect(credential).toEqual({ present: true, token: 'test-sign-in-token' });
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(JSON.stringify(credential)).not.toContain(unusedRefresh);
  });

  it('picks the usable entry with the greatest expires_at', () => {
    const file = fileWith({
      early: { key: 'early-token', expires_at: futureExpiry },
      later: { key: 'later-token', expires_at: '2027-01-01T00:00:00.000Z' },
      expired: { key: expiredToken, expires_at: '2026-01-01T00:00:00.000Z' },
    });

    expect(readGrokSignIn(file, now)).toEqual({
      present: true,
      token: 'later-token',
    });
  });

  it('treats an unparseable expires_at as still usable, and a past one as signed out', () => {
    const open = fileWith({
      one: { key: 'open-token', expires_at: 'not-a-date' },
    });

    const expired = fileWith({
      one: {
        key: expiredToken,
        expires_at: pastExpiry,
        refresh_token: unusedRefresh,
      },
    });

    expect(readGrokSignIn(open, now)).toEqual({
      present: true,
      token: 'open-token',
    });
    expect(readGrokSignIn(expired, now)).toEqual({
      present: false,
      reason: grokSignInReason,
    });
  });

  it('reports a missing file as signed out and a corrupt file as unreadable', () => {
    const missing = join(mkdtempSync(join(tmpdir(), signInFolder)), authFile);
    const corrupt = join(mkdtempSync(join(tmpdir(), signInFolder)), authFile);

    writeFileSync(corrupt, '{');

    expect(readGrokSignIn(missing, now)).toEqual({
      present: false,
      reason: grokSignInReason,
    });
    expect(readGrokSignIn(corrupt, now)).toEqual({
      present: false,
      reason: grokUnreadableReason,
    });
    expect(readFileSync(corrupt, 'utf8')).toBe('{');
  });

  it('refreshes an expired sign-in and re-reads the updated token', async () => {
    const file = fileWith({
      one: { key: expiredToken, expires_at: pastExpiry },
    });

    let refreshes = 0;

    const credential = await readOrRefreshGrokSignIn(
      file,
      async () => {
        refreshes += 1;
        writeFileSync(
          file,
          JSON.stringify({
            one: {
              key: 'refreshed-token',
              expires_at: futureExpiry,
            },
          }),
        );
      },
      () => now,
    );

    expect(refreshes).toBe(1);
    expect(credential).toEqual({ present: true, token: 'refreshed-token' });
  });

  it.each([
    {
      label: 'valid',
      setup: (): string =>
        fileWith({ one: { key: 'valid-token', expires_at: futureExpiry } }),
      expected: { present: true, token: 'valid-token' },
    },
    {
      label: 'missing',
      setup: (): string =>
        join(mkdtempSync(join(tmpdir(), signInFolder)), authFile),
      expected: { present: false, reason: grokSignInReason },
    },
    {
      label: 'corrupt',
      setup: (): string => {
        const file = join(mkdtempSync(join(tmpdir(), signInFolder)), authFile);
        writeFileSync(file, '{');

        return file;
      },
      expected: { present: false, reason: grokUnreadableReason },
    },
  ])(
    'does not refresh when the sign-in is $label',
    async ({ setup, expected }) => {
      let refreshes = 0;

      const refresh = async (): Promise<void> => {
        refreshes += 1;
      };

      expect(
        await readOrRefreshGrokSignIn(setup(), refresh, () => now),
      ).toEqual(expected);
      expect(refreshes).toBe(0);
    },
  );

  it('reports signed out when refreshing an expired sign-in fails', async () => {
    const file = fileWith({
      one: { key: expiredToken, expires_at: pastExpiry },
    });

    const credential = await readOrRefreshGrokSignIn(
      file,
      async () => {
        throw new Error('grok not installed');
      },
      () => now,
    );

    expect(credential).toEqual({ present: false, reason: grokSignInReason });
  });
});
