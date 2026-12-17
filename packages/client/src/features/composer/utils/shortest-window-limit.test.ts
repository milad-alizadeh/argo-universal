import { expect, it } from 'vitest';
import { shortestWindowLimit } from './shortest-window-limit';
import type { UsageLimit } from './status';

const fiveHour: UsageLimit = {
  label: '5-hour limit',
  usedPercent: 54,
  window: 'five_hour',
};

const weekly: UsageLimit = {
  label: 'Weekly limit',
  usedPercent: 71,
  window: 'week',
};

const monthly: UsageLimit = {
  label: 'Monthly extra usage',
  usedPercent: 12,
  window: 'month',
};

const daily: UsageLimit = {
  label: 'Daily limit',
  usedPercent: 3,
  window: 'day',
};

it('picks the shortest window, not the first or the most used limit', () => {
  expect(shortestWindowLimit([weekly, monthly, fiveHour])).toBe(fiveHour);
});

it.each([
  { limits: [monthly, weekly], shortest: weekly },
  { limits: [weekly, daily], shortest: daily },
  { limits: [monthly, daily, fiveHour], shortest: fiveHour },
])('picks $shortest.label', ({ limits, shortest }) => {
  expect(shortestWindowLimit(limits)).toBe(shortest);
});

it('puts a limit with no window or another window after every known window', () => {
  const unnamed: UsageLimit = { label: 'Credits', usedPercent: 90 };
  const other: UsageLimit = { ...unnamed, window: 'other' };

  expect(shortestWindowLimit([unnamed, other, monthly])).toBe(monthly);
  expect(shortestWindowLimit([unnamed, other])).toBe(unnamed);
});

it('keeps the order it was given among limits of the same window, so the most used comes first', () => {
  const modelWeekly: UsageLimit = { ...weekly, label: 'Weekly Fable limit' };

  expect(shortestWindowLimit([modelWeekly, weekly])).toBe(modelWeekly);
});

it('has no limit to pick from none', () => {
  expect(shortestWindowLimit([])).toBeUndefined();
});
