import { expect, it } from 'vitest';
import {
  feedKey,
  feedQueryDefaults,
  sessionIdOf,
  snapshotKey,
  snapshotQueryDefaults,
} from './feed-query';

it('names the Session a Feed or snapshot key belongs to', () => {
  expect(sessionIdOf(feedKey('server-1', 'session-1'))).toBe('session-1');
  expect(sessionIdOf(snapshotKey('server-1', 'session-2'))).toBe('session-2');
});

// A phone opens Session after Session; a Feed nobody shows leaves memory soon, and the Device's copy opens it again.
it('lets a Feed and its snapshot go from memory within half an hour of nothing showing them', () => {
  const halfAnHourMs = 30 * 60_000;

  expect(feedQueryDefaults.gcTime).toBeLessThanOrEqual(halfAnHourMs);
  expect(snapshotQueryDefaults.gcTime).toBe(feedQueryDefaults.gcTime);
});
