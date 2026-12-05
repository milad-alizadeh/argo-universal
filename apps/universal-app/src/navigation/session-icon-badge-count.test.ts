import { expect, test } from 'vitest';
import { sessionIconBadgeCount } from './session-icon-badge-count';

test('one paired Server supplies the iPhone icon count', () => {
  expect(sessionIconBadgeCount('ios', 1, 2)).toBe(2);
  expect(sessionIconBadgeCount('ios', 1, 0)).toBe(0);
});

test('the iPhone clears the icon count with multiple paired Servers', () => {
  expect(sessionIconBadgeCount('ios', 2, 2)).toBe(0);
});

test('Android supplies the total to launchers that support badges', () => {
  expect(sessionIconBadgeCount('android', 2, 2)).toBe(2);
  expect(sessionIconBadgeCount('android', 2, 0)).toBe(0);
});
