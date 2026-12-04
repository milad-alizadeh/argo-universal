import { expect, it } from 'vitest';
import { feedKey, sessionIdOf, snapshotKey } from './feed-query';

it('names the Session a Feed or snapshot key belongs to', () => {
  expect(sessionIdOf(feedKey('server-1', 'session-1'))).toBe('session-1');
  expect(sessionIdOf(snapshotKey('server-1', 'session-2'))).toBe('session-2');
});
