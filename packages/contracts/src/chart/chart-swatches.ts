import {
  chartDefaults,
  type chartPalettes,
  type chartRoles,
  type hueTones,
  type tones,
} from '../kit-tokens';
import type { ChartFieldsData } from '../plugins/visual-props';

type Tone = (typeof tones)[number];

type HueTone = (typeof hueTones)[number];

type ChartRole = (typeof chartRoles)[number];

type ChartPalette = (typeof chartPalettes)[number];

export type ChartLine = 'solid' | 'dashed' | 'dotted';

/** How one series draws: a tone or hue, an optional shade step from 0 (100) to 8 (900), and its line. */
export interface ChartSwatch {
  family: Tone | HueTone;
  shade?: number;
  line: ChartLine;
  emphasis: boolean;
}

type SwatchSeries = Pick<ChartFieldsData['series'][number], 'role' | 'tone'>;

type SwatchChart = Pick<ChartFieldsData, 'palette'> & {
  series: readonly SwatchSeries[];
};

// Shade indexes count from the 100 step as 0.
const shadeIndex = { s200: 1, s300: 2, s400: 3, s500: 4, s700: 6 } as const;

const solid = (family: ChartSwatch['family'], shade?: number): ChartSwatch =>
  shade === undefined
    ? { family, line: 'solid', emphasis: false }
    : { family, shade, line: 'solid', emphasis: false };

// A role names what a series is, so it looks the same in every Session.
const roleSwatches: Record<ChartRole, ChartSwatch> = {
  subject: { ...solid('info'), emphasis: true },
  compare: solid('done'),
  baseline: { ...solid('muted', shadeIndex.s400), line: 'dashed' },
  target: { ...solid('neutral'), line: 'dotted' },
  good: solid('success'),
  risk: solid('warning'),
  bad: solid('danger'),
};

// The category hues: blue and violet first, then the hues with no meaning. Pure red and green are left out.
const categoryFamilies: ChartSwatch['family'][] = [
  'info',
  'teal',
  'done',
  'pink',
  'cyan',
  'indigo',
  'lime',
  'slate',
];

const categoryShade = 5;

// Bad to good through a quiet middle: the stops a diverging palette spreads its series across.
const divergingStops: ChartSwatch[] = [
  solid('danger', shadeIndex.s700),
  solid('danger', shadeIndex.s500),
  solid('danger', shadeIndex.s300),
  solid('muted', shadeIndex.s200),
  solid('success', shadeIndex.s300),
  solid('success', shadeIndex.s500),
  solid('success', shadeIndex.s700),
];

const orderedRange = { first: 1, last: 8, single: 5 } as const;

function spread(index: number, count: number, last: number): number {
  return count > 1 ? Math.round((index * last) / (count - 1)) : last / 2;
}

function categories(count: number, used: Set<string>): ChartSwatch[] {
  const free = categoryFamilies.filter((family) => !used.has(family));

  return Array.from({ length: count }, (_, index) =>
    solid(free[index % Math.max(free.length, 1)] ?? 'slate', categoryShade),
  );
}

function orderedShades(count: number, used: Set<string>): ChartSwatch[] {
  const family = used.has('info') ? 'teal' : 'info';

  return Array.from({ length: count }, (_, index) =>
    solid(
      family,
      count > 1
        ? orderedRange.first +
            spread(index, count, orderedRange.last - orderedRange.first)
        : orderedRange.single,
    ),
  );
}

function diverging(count: number): ChartSwatch[] {
  const last = divergingStops.length - 1;

  return Array.from(
    { length: count },
    (_, index) =>
      divergingStops[Math.round(spread(index, count, last))] ?? solid('muted'),
  );
}

function paletteSwatches(
  palette: ChartPalette,
  count: number,
  used: Set<string>,
): ChartSwatch[] {
  if (palette === 'ordered') return orderedShades(count, used);

  if (palette === 'diverging') return diverging(count);

  return categories(count, used);
}

function namedSwatch(series: SwatchSeries): ChartSwatch | undefined {
  if (series.role) return roleSwatches[series.role];

  return series.tone ? solid(series.tone) : undefined;
}

/** Each series' swatch, in order: a role or tone first, then the Chart's palette for the rest. */
export function chartSwatches(chart: SwatchChart): ChartSwatch[] {
  const named = chart.series.map(namedSwatch);
  const used = new Set(named.flatMap((swatch) => swatch?.family ?? []));
  const unnamed = named.filter((swatch) => !swatch).length;

  const fromPalette = paletteSwatches(
    chart.palette ?? chartDefaults.palette,
    unnamed,
    used,
  );

  return named.map((swatch) => swatch ?? fromPalette.shift() ?? solid('muted'));
}

/** Two series with the same key would draw alike. */
export const swatchKey = ({ family, shade, line }: ChartSwatch): string =>
  `${family}:${shade ?? 'token'}:${line}`;
