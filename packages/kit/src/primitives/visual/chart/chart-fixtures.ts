import {
  chartFields,
  withDistinctSwatches,
} from '@repo/contracts/plugins/visual-props';
import fixtures from '@repo/mocks/plugins/chart.json' with { type: 'json' };
import type { ChartProps } from './chart';

// One Plugin-shaped chart per kind, shared with the registry story and the Server's validation test.
const drawnProps = withDistinctSwatches(chartFields.omit({ onPress: true }));

const chart = (name: keyof typeof fixtures): ChartProps =>
  drawnProps.parse(fixtures[name]);

export const lineChart = chart('line');

// A chart has no gridlines unless it asks for them.
export const gridlinesLineChart = { ...lineChart, grid: true };

export const barChart = chart('bar');

export const groupedBarChart = chart('groupedBar');

export const stackedBarChart = chart('stackedBar');

export const areaChart = chart('area');

export const stackedAreaChart = chart('stackedArea');

export const scatterChart = chart('scatter');

export const pieChart = chart('pie');

export const donutChart = chart('donut');

const steps = (values: number[]): { x: number; y: number }[] =>
  values.map((y, index) => ({ x: index + 1, y }));

// Series that say what they are: the main line, last period's dashes and a target's dots.
export const rolesChart = drawnProps.parse({
  kind: 'line',
  label: 'Response time',
  subtitle: 'Seconds, this week against last',
  series: [
    {
      name: 'This week',
      role: 'subject',
      points: steps([9, 8, 9, 6, 5, 4, 3]),
    },
    {
      name: 'Last week',
      role: 'baseline',
      points: steps([7, 9, 6, 8, 5, 7, 6]),
    },
    { name: 'Limit', role: 'target', points: steps([7, 7, 7, 7, 7, 7, 7]) },
  ],
});

// Outcomes keep their meaning: good, at risk and bad.
export const outcomesChart = drawnProps.parse({
  kind: 'bar',
  label: 'Checks by result',
  stacked: true,
  series: [
    { name: 'Passed', role: 'good', points: steps([40, 44, 38, 52, 58]) },
    { name: 'Flaky', role: 'risk', points: steps([8, 6, 10, 4, 2]) },
    { name: 'Failed', role: 'bad', points: steps([6, 4, 8, 2, 1]) },
  ],
});

// Unordered groups take hues that mean nothing.
export const categoriesChart = drawnProps.parse({
  kind: 'bar',
  label: 'Items by group',
  stacked: true,
  series: ['North', 'South', 'East', 'West', 'Centre'].map((name, index) => ({
    name,
    points: steps([12, 14, 10, 16].map((value) => value - index * 2)),
  })),
});

// An ordered scale runs light to dark in one hue.
export const orderedChart = drawnProps.parse({
  kind: 'bar',
  label: 'Items by size',
  palette: 'ordered',
  series: ['Small', 'Medium', 'Large', 'Extra large'].map((name, index) => ({
    name,
    points: steps([20 - index * 4, 16 - index * 3, 12 - index * 2]),
  })),
});

// A scale from bad to good through a quiet middle.
export const divergingChart = drawnProps.parse({
  kind: 'bar',
  label: 'Answers by rating',
  palette: 'diverging',
  stacked: true,
  series: ['Poor', 'Fair', 'Neutral', 'Good', 'Great'].map((name, index) => ({
    name,
    points: steps([4 + index, 6, 8 - index, 5 + index * 2]),
  })),
});
