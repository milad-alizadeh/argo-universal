import { expect, it } from 'vitest';
import { chartProps } from './visual-props';

const series = { name: 'Files', tone: 'accent', points: [{ x: 0, y: 1 }] };

const chart = { kind: 'line', label: 'Files', series: [series] };

it('accepts a series whose points have distinct x values', () => {
  const points = [
    { x: 0, y: 1 },
    { x: 1, y: 2 },
  ];

  expect(
    chartProps.safeParse({ ...chart, series: [{ ...series, points }] }).success,
  ).toBe(true);
});

it('refuses a series that repeats an x value', () => {
  const points = [
    { x: 1, y: 1 },
    { x: 1, y: 2 },
  ];

  const result = chartProps.safeParse({
    ...chart,
    series: [{ ...series, points }],
  });

  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.message).toBe(
    'each series must use distinct x values',
  );
});

it('allows two series to share an x value', () => {
  const other = { ...series, name: 'Other', tone: 'success' };

  expect(
    chartProps.safeParse({ ...chart, series: [series, other] }).success,
  ).toBe(true);
});

const points = [{ x: 0, y: 1 }];

it('lets a series name its role instead of a tone', () => {
  const result = chartProps.safeParse({
    ...chart,
    subtitle: 'Per week',
    series: [
      { name: 'This week', role: 'subject', points },
      { name: 'Last week', role: 'baseline', points },
    ],
  });

  expect(result.success).toBe(true);
});

it('refuses a series that sets both a role and a tone', () => {
  const result = chartProps.safeParse({
    ...chart,
    series: [{ name: 'Merged', role: 'subject', tone: 'info', points }],
  });

  expect(result.error?.issues[0]?.message).toBe(
    'a series takes a role or a tone, not both',
  );
});

it('refuses two series that would draw in the same colour', () => {
  const result = chartProps.safeParse({
    ...chart,
    series: [
      { name: 'Failed', role: 'bad', points },
      { name: 'Errored', role: 'bad', points },
    ],
  });

  expect(result.error?.issues[0]?.message).toBe(
    'series must draw in distinct colours',
  );
});

it('colours series without a role or tone from the palette', () => {
  const result = chartProps.safeParse({
    ...chart,
    palette: 'ordered',
    series: ['S', 'M', 'L'].map((name) => ({ name, points })),
  });

  expect(result.success).toBe(true);
});
