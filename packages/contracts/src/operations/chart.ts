import { z } from 'zod';
import { chartPalettes, chartRoles } from '../kit-tokens';
import {
  chartLimits,
  chartFields,
  visualLabelLength,
} from '../plugins/visual-props';
import type { ImageVisibility } from './image-visibility';
import type { OperationDefinition } from './index';

const example = [
  '```chart',
  '{"kind":"line","label":"Weekly deliveries","subtitle":"Per week","series":[{"name":"Delivered","role":"subject","points":[{"x":1,"y":12},{"x":2,"y":19}]},{"name":"Last month","role":"baseline","points":[{"x":1,"y":10},{"x":2,"y":14}]}]}',
  '```',
].join('\n');

export const defaultChartPreviewWidth = 390;

export const defaultChartPreviewTheme = 'light';

const minimumContentWidth = 240;

const maximumContentWidth = 1200;

const maximumBase64Length = 4_194_304;

const ChartPreviewWidth = z
  .number()
  .int()
  .min(minimumContentWidth)
  .max(maximumContentWidth);

const ChartPreviewTheme = z.enum(['light', 'dark']);

export const ChartPreviewDraft = z.strictObject({
  fence: z.string(),
  width: ChartPreviewWidth,
  theme: ChartPreviewTheme,
});

export type ChartPreviewDraft = z.infer<typeof ChartPreviewDraft>;

export const chartPreviewFragment = '#argo-chart-preview';

export const chartPreviewRendererKey = 'argoChartPreview';

export const ChartPreviewBounds = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type ChartPreviewBounds = z.infer<typeof ChartPreviewBounds>;

export interface ChartPreviewRenderer {
  draw(draft: ChartPreviewDraft): Promise<ChartPreviewBounds | null>;
}

const ChartPreviewImage = z.strictObject({
  mimeType: z.literal('image/png'),
  data: z.base64().min(1).max(maximumBase64Length),
});

const ChartPreviewUnavailable = z.strictObject({
  status: z.literal('unavailable'),
  reason: z.string(),
});

const ChartPreviewCaptured = z.strictObject({
  status: z.literal('captured'),
  image: ChartPreviewImage,
});

export const ChartPreviewAnswer = z.discriminatedUnion('status', [
  ChartPreviewUnavailable,
  ChartPreviewCaptured,
]);

export type ChartPreviewAnswer = z.infer<typeof ChartPreviewAnswer>;

export const ChartPreviewRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({
    type: z.literal('capture'),
    requestId: z.string(),
    draft: ChartPreviewDraft,
  }),
]);

export type ChartPreviewRequest = z.infer<typeof ChartPreviewRequest>;

export const ChartPreviewReply = z.strictObject({
  requestId: z.string(),
  answer: ChartPreviewAnswer,
});

export type ChartPreviewReply = z.infer<typeof ChartPreviewReply>;

const ChartPreviewInput = z.strictObject({
  fence: z.string().meta({
    description:
      'Supply one complete chart fence, including the opening and closing markers, with strict JSON inside. ' +
      `Set kind to one of ${chartFields.shape.kind.options.join(', ')} and give the Chart a label of ${visualLabelLength.minimum} to ${visualLabelLength.maximum} characters; the label is its visible title. An optional subtitle gives the range or unit. ` +
      `Use series for up to ${chartLimits.series} named series. Each series has a name of ${visualLabelLength.minimum} to ${visualLabelLength.maximum} characters and up to ${chartLimits.pointsPerSeries} points. ` +
      `Colour carries meaning, so do not pick colours. Give a series a role when it means something: ${chartRoles.join(', ')}. ` +
      'subject is the main series, compare a rival of equal weight, baseline a previous period or average (grey dashes), target a goal or limit (dark dots), and good, risk and bad are outcomes such as passed, flaky and failed. ' +
      `Series without a role take colours from the palette: ${chartPalettes.join(', ')}. Use categories for unordered groups such as Projects, ordered for sizes or weeks, and diverging for a scale from bad to good (at most seven series). Two series may not draw alike. ` +
      'Each point has finite numeric x and y values. Each x must be unique within its series. ' +
      'The optional stacked and grid fields are booleans. Omit action fields. Two chart fences sent back to back share a row on wide screens.',
    examples: [example],
  }),
  width: ChartPreviewWidth.optional().describe(
    `Feed content width in CSS pixels. Defaults to ${defaultChartPreviewWidth}.`,
  ),
  theme: ChartPreviewTheme.optional().describe(
    `Web theme for the preview. Defaults to ${defaultChartPreviewTheme}.`,
  ),
});

export const ChartPreviewCapturedResult = ChartPreviewCaptured.extend({
  valid: z.literal(true),
  platform: z.literal('web'),
  width: ChartPreviewWidth,
  theme: ChartPreviewTheme,
});

const ChartPreviewResult = z.discriminatedUnion('valid', [
  z.strictObject({
    valid: z.literal(false),
    problems: z.array(
      z.strictObject({
        path: z.array(z.union([z.string(), z.number().int().nonnegative()])),
        message: z.string(),
      }),
    ),
  }),
  z.discriminatedUnion('status', [
    ChartPreviewUnavailable.extend({ valid: z.literal(true) }),
    ChartPreviewCapturedResult,
  ]),
]);

const chartVisibility: ImageVisibility = {
  forAgent(result) {
    const capture = ChartPreviewCapturedResult.safeParse(result);

    if (!capture.success) return null;

    const { image, valid, status, platform, width, theme } = capture.data;

    return { summary: { valid, status, platform, width, theme }, image };
  },
  forToolCall(result) {
    return ChartPreviewCapturedResult.safeParse(result).success
      ? { valid: true, status: 'captured' }
      : null;
  },
};

export const chartOperations = {
  'chart.preview': {
    id: 'chart.preview',
    label: 'Preview Chart',
    icon: 'diagram',
    description:
      'Preview the exact Chart fence before sending it in an Agent message. Correct any reported field errors before sending.',
    params: ChartPreviewInput,
    result: ChartPreviewResult,
    imageVisibility: chartVisibility,
    tier: 'read',
    policy: 'allow',
    keywords: ['chart', 'plot', 'validate', 'preview', 'fence'],
  },
} as const satisfies Record<string, OperationDefinition>;
