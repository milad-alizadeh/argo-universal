import { expect, it } from 'vitest';
import { chartSwatches } from './chart-swatches';

const families = (swatches: ReturnType<typeof chartSwatches>): string[] =>
  swatches.map(({ family, shade }) => `${family}${shade ?? ''}`);

it('draws a role the same way in every Chart', () => {
  const [subject, baseline, target] = chartSwatches({
    series: [{ role: 'subject' }, { role: 'baseline' }, { role: 'target' }],
  });

  expect(subject).toMatchObject({ family: 'info', emphasis: true });
  expect(baseline).toMatchObject({ family: 'muted', line: 'dashed' });
  expect(target).toMatchObject({ family: 'neutral', line: 'dotted' });
});

it('gives categories hues without a meaning of good or bad', () => {
  const swatches = chartSwatches({ series: [{}, {}, {}, {}] });

  expect(families(swatches)).toEqual(['info5', 'teal5', 'done5', 'pink5']);
});

it('skips a category hue that a role already uses', () => {
  const swatches = chartSwatches({ series: [{ role: 'subject' }, {}, {}] });

  expect(families(swatches)).toEqual(['info', 'teal5', 'done5']);
});

it('spreads an ordered palette from light to dark in one hue', () => {
  const swatches = chartSwatches({ palette: 'ordered', series: [{}, {}, {}] });

  expect(families(swatches)).toEqual(['info1', 'info5', 'info8']);
});

it('spreads a diverging palette from bad through quiet to good', () => {
  const swatches = chartSwatches({
    palette: 'diverging',
    series: [{}, {}, {}],
  });

  expect(families(swatches)).toEqual(['danger6', 'muted1', 'success6']);
});

it('keeps an existing tone as it was', () => {
  const [only] = chartSwatches({ series: [{ tone: 'warning' }] });

  expect(only).toEqual({ family: 'warning', line: 'solid', emphasis: false });
});

it('moves an ordered palette off blue when the subject holds it', () => {
  const swatches = chartSwatches({
    palette: 'ordered',
    series: [{ role: 'subject' }, {}, {}],
  });

  expect(families(swatches)).toEqual(['info', 'teal1', 'teal8']);
});
