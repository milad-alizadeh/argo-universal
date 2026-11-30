import {
  type ChartLine,
  type ChartSwatch,
  chartSwatches,
} from '@repo/contracts/kit-chart';
import { hueTones, tones } from '@repo/contracts/kit-tokens';
import { useMemo } from 'react';
import { useCSSVariable } from 'uniwind';
import { toneShadeSteps } from '#primitives/native/tone-shades';
import { type NativeTheme, useNativeTheme } from '../../../native-theme';
import { toneColor } from '../canvas/canvas-colors';
import { skiaColor } from '../canvas/canvas-srgb';
import type { ChartProps } from './chart-data';

export interface SeriesStyle {
  color: string;
  line: ChartLine;
  emphasis: boolean;
}

const families = [...tones, ...hueTones];

const shadeTokens = families.flatMap((family) =>
  toneShadeSteps.map((step) => `--color-tone-${family}-${step}`),
);

const toneSet: ReadonlySet<string> = new Set(tones);

const isTone = (family: string): family is (typeof tones)[number] =>
  toneSet.has(family);

function swatchColor(
  { family, shade }: ChartSwatch,
  theme: NativeTheme,
  shades: (string | number | undefined)[],
): string {
  if (shade === undefined)
    return (isTone(family) && toneColor(family, theme)) || '';

  const value =
    shades[families.indexOf(family) * toneShadeSteps.length + shade];

  return typeof value === 'string' ? skiaColor(value) : '';
}

// Each series' colour and line from its role, tone or the Chart's palette, in the current theme.
export function useSeriesStyles(
  props: Pick<ChartProps, 'series' | 'palette'>,
): SeriesStyle[] {
  const theme = useNativeTheme();
  const shades = useCSSVariable(shadeTokens);
  const { series, palette } = props;

  return useMemo(
    () =>
      chartSwatches({ series, palette }).map((swatch) => ({
        color: swatchColor(swatch, theme, shades),
        line: swatch.line,
        emphasis: swatch.emphasis,
      })),
    [series, palette, theme, shades],
  );
}
