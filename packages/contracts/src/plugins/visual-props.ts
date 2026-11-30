import { z } from 'zod';
import { chartSwatches, swatchKey } from '../chart/chart-swatches';
import { chartDefaults, chartPalettes, chartRoles, tones } from '../kit-tokens';
import { svgProps } from './core-kit-props';
import { svgCharacterLimit } from './wire-limits';

export const visualLabelLength = { minimum: 1, maximum: 120 } as const;

export const chartLimits = { pointsPerSeries: 2000, series: 8 } as const;

const number = z.number().finite();

const label = z
  .string()
  .min(visualLabelLength.minimum)
  .max(visualLabelLength.maximum);

const point = z.strictObject({ x: number, y: number });

const series = z.strictObject({
  name: label,
  role: z
    .enum(chartRoles)
    .optional()
    .describe(
      'What the series is: subject, compare, baseline, target, good, risk or bad. Argo picks its colour and line.',
    ),
  tone: z.enum(tones).optional(),
  points: z
    .array(point)
    .max(chartLimits.pointsPerSeries)
    .refine(distinctXs, 'each series must use distinct x values'),
});

export const chartFields = z.strictObject({
  kind: z.enum(['line', 'bar', 'area', 'scatter', 'pie', 'donut']),
  label: label.describe(
    "The Chart's title, shown above it when it stands alone.",
  ),
  subtitle: label
    .optional()
    .describe('A line under the title, such as the range or unit.'),
  palette: z
    .enum(chartPalettes)
    .optional()
    .meta({ default: chartDefaults.palette })
    .describe(
      'Colours for series without a role or tone: categories, ordered (light to dark) or diverging (bad to good).',
    ),
  stacked: z.boolean().optional(),
  grid: z
    .boolean()
    .optional()
    .meta({ default: chartDefaults.grid })
    .describe('Gridlines behind the plot at each axis tick.'),
  onPress: svgProps.shape.onPress,
  series: z
    .array(series)
    .max(chartLimits.series)
    .refine(singleColourSource, 'a series takes a role or a tone, not both'),
});

// Two series that resolve to one colour and line could not be told apart.
export const withDistinctSwatches = <
  T extends z.ZodType<z.output<typeof chartFields>>,
>(
  schema: T,
): T =>
  schema.refine(distinctSwatches, {
    message: 'series must draw in distinct colours',
    path: ['series'],
  });

export const chartProps = withDistinctSwatches(chartFields);

// A Chart as data alone, as an Agent's fence and the kit's fixtures carry it.
export const chartData = withDistinctSwatches(
  chartFields.omit({ onPress: true }),
);

export const canvasProps = z.strictObject({
  label,
  width: number.positive(),
  height: number.positive(),
  aspectRatio: number.positive().optional(),
  camera: z.enum(['fixed', 'pan-zoom']),
  selectedKey: z.string().optional(),
});

const drawing = z.strictObject({
  tone: z.enum(tones),
  intensity: number.min(0).max(1).optional(),
  fill: z.boolean().optional(),
  stroke: z.boolean().optional(),
  strokeWidth: number.nonnegative().optional(),
  label: label.optional(),
  onPress: svgProps.shape.onPress,
});

const xy = { x: number.optional(), y: number.optional() };

const transform = z.union([number, z.tuple([number, number])]).optional();

export const visualDataProps = {
  Chart: chartProps,
  Canvas: canvasProps,
  'Canvas.Rect': drawing.extend({
    ...xy,
    width: number.nonnegative(),
    height: number.nonnegative(),
    rx: number.nonnegative().optional(),
    ry: number.nonnegative().optional(),
  }),
  'Canvas.Circle': drawing.extend({
    cx: number,
    cy: number,
    r: number.nonnegative(),
  }),
  'Canvas.Line': drawing.extend({
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  }),
  'Canvas.Path': drawing.extend({ d: z.string().max(svgCharacterLimit) }),
  'Canvas.Text': drawing.extend({ ...xy, text: z.string() }),
  'Canvas.Group': drawing.partial().extend({
    translate: z.tuple([number, number]).optional(),
    scale: transform,
    rotate: number.optional(),
  }),
};

export const visualSchemas = new Map<string, z.ZodObject>(
  Object.entries({ Svg: svgProps.strict(), ...visualDataProps }),
);

function singleColourSource(data: z.output<typeof series>[]): boolean {
  return data.every((item) => !(item.role && item.tone));
}

export type ChartFieldsData = z.output<typeof chartFields>;

function distinctSwatches(chart: ChartFieldsData): boolean {
  const keys = chartSwatches(chart).map(swatchKey);

  return new Set(keys).size === keys.length;
}

function distinctXs(points: z.output<typeof point>[]): boolean {
  return new Set(points.map((item) => item.x)).size === points.length;
}
