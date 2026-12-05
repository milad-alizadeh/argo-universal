import { expect, it } from 'vitest';
import { NotificationAttention } from './attention';

it('suppresses only the Feed shown on a Device with a live attention lease', () => {
  let time = 0;
  const attention = new NotificationAttention(30, () => time);
  attention.report('phone-connection', 'phone', 'session');

  expect(attention.includes('desktop', 'session')).toBe(false);
  expect(attention.includes('phone', 'another-session')).toBe(false);
  expect(attention.includes('phone', 'session')).toBe(true);

  time = 31;
  expect(attention.includes('phone', 'session')).toBe(false);
});
