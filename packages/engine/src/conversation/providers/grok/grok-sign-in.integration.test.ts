import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grokSignInReason, grokUnreadableReason } from './grok-reasons';
import { readGrokSignIn } from './grok-sign-in';

const now = Date.parse('2026-12-09T00:00:00.000Z');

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
        expires_at: '2026-12-10T00:00:00.000Z',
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
      early: { key: 'early-token', expires_at: '2026-12-10T00:00:00.000Z' },
      later: { key: 'later-token', expires_at: '2027-01-01T00:00:00.000Z' },
      expired: { key: 'expired-token', expires_at: '2026-01-01T00:00:00.000Z' },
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
        key: 'expired-token',
        expires_at: '2020-01-01T00:00:00.000Z',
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
});
