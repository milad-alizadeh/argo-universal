import { type ReactElement, type ReactNode, useContext } from 'react';
import { Pressable, type PressableProps, View } from 'react-native';
import { ListTileContext } from '../../../list-context';
import { CanvasBoundary, CanvasFallback } from '../canvas/canvas-boundary';
import { useSvgDrawing } from '../svg/svg-budget';
import type { ChartProps } from './chart-data';
import { ChartHeading } from './chart-heading';
import { ChartLoader } from './chart-loader';
import { ChartTable } from './chart-table';
import { useChartIntersection } from './use-chart-intersection';
import { useTableMounted } from './use-table-mounted';

export type { ChartProps } from './chart-data';

const chartWidth = 16;

const chartHeight = 9;

const tileFrame = { width: '100%', height: '100%' } as const;

const inlineFrame = {
  width: '100%',
  aspectRatio: chartWidth / chartHeight,
} as const;

const stretch = { flex: 1 } as const;

const imageLabel = ({ label, subtitle }: ChartProps): string =>
  subtitle ? `${label}, ${subtitle}` : label;

const pressProps = (props: ChartProps): PressableProps => ({
  accessible: true,
  accessibilityLabel: imageLabel(props),
  accessibilityRole: props.onPress ? 'button' : 'image',
  onPress: props.onPress,
  style: stretch,
});

function ChartImage({
  props,
  children,
}: {
  props: ChartProps;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <Pressable {...pressProps(props)}>
      {/* The Pressable names the chart; the drawing and its fallback would name it twice. */}
      <View aria-hidden style={stretch}>
        {children}
      </View>
    </Pressable>
  );
}

function LabelledDrawing({
  props,
  draws,
  still,
}: {
  props: ChartProps;
  draws: boolean;
  still: boolean;
}): React.JSX.Element {
  return draws ? (
    <CanvasBoundary label={props.label} source={props.series}>
      <ChartLoader {...props} still={still} />
    </CanvasBoundary>
  ) : (
    <CanvasFallback label={props.label} />
  );
}

// Data in, drawing out: Plugins never see Victory or Skia, so the renderer can change (ADR-0028).
export function Chart({
  fallback,
  ...props
}: ChartProps & { fallback?: ReactElement }): React.JSX.Element {
  const tile = useContext(ListTileContext);
  const { visible, attach } = useChartIntersection();
  const live = useSvgDrawing('skia', visible);
  const draws = visible ?? live;
  const table = useTableMounted();

  if (fallback && visible === undefined && !draws) return fallback;

  // The table sits beside the labelled drawing: inside it, an image or button would hide the rows.
  const drawing = (
    <View ref={attach} style={tile ? tileFrame : inlineFrame}>
      <ChartImage props={props}>
        {fallback && draws ? (
          <ChartLoader {...props} still={!live} />
        ) : (
          <LabelledDrawing props={props} draws={draws} still={!live} />
        )}
      </ChartImage>
      {table ? <ChartTable props={props} /> : null}
    </View>
  );

  // A tile's card names the Chart; standing alone, it carries its own title and legend.
  const chart = tile ? (
    drawing
  ) : (
    <View className="w-full gap-2.5">
      <ChartHeading props={props} />
      {drawing}
    </View>
  );

  if (!fallback) return chart;

  return (
    <CanvasBoundary
      label={props.label}
      source={props.series}
      fallback={fallback}
    >
      {chart}
    </CanvasBoundary>
  );
}
