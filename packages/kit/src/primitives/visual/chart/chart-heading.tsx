import { View, type ViewStyle } from 'react-native';
import { Text } from '#primitives/content/text';
import { type ChartProps, isPolar, seriesKey } from './chart-data';
import { chartHeading } from './chart-drawing-markers';
import { type SeriesStyle, useSeriesStyles } from './use-series-styles';

const heading = { gap: 8 } as const;

const legend = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  columnGap: 16,
  rowGap: 4,
} as const;

const entry = { flexDirection: 'row', alignItems: 'center', gap: 6 } as const;

const swatchSize = 10;

const swatch = (color: string): ViewStyle => ({
  width: swatchSize,
  height: swatchSize,
  borderRadius: 3,
  backgroundColor: color,
});

// A pie names its slices beside it, and one series is named by the title.
const hasLegend = ({ kind, series }: ChartProps): boolean =>
  !isPolar(kind) && series.length > 1;

const legendEntries = (
  { series }: ChartProps,
  styles: SeriesStyle[],
): { key: string; name: string; color: string }[] =>
  series.map(({ name }, index) => ({
    key: seriesKey(index),
    name,
    color: styles[index]?.color ?? '',
  }));

function Legend({
  props,
  styles,
}: {
  props: ChartProps;
  styles: SeriesStyle[];
}): React.JSX.Element {
  return (
    <View style={legend}>
      {legendEntries(props, styles).map(({ key, name, color }) => (
        <View key={key} style={entry}>
          <View style={swatch(color)} />
          <Text role="secondary" numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
    </View>
  );
}

// The title, subtitle and legend of a Chart that stands alone; the image label already speaks them.
export function ChartHeading({
  props,
}: {
  props: ChartProps;
}): React.JSX.Element {
  const styles = useSeriesStyles(props);

  return (
    <View aria-hidden style={heading} testID={chartHeading}>
      <View>
        <Text role="heading" aria-level={3}>
          {props.label}
        </Text>
        {props.subtitle ? (
          <Text role="secondary" tone="muted">
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {hasLegend(props) ? <Legend props={props} styles={styles} /> : null}
    </View>
  );
}
