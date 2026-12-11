import { View } from 'react-native';
import { Text } from '#primitives/content/text';
import { type ChartProps, isPolar, seriesKey } from './chart-data';
import { chartHeading } from './chart-drawing-markers';
import { type SeriesStyle, useSeriesStyles } from './use-series-styles';

// The Paper legend's swatch corner, between the radius scale's steps.
const swatchCorner = 3;

// A pie names its slices beside it, and one series is named by the title.
const hasLegend = ({ kind, series }: ChartProps): boolean =>
  !isPolar(kind) && series.length > 1;

function Legend({
  props,
  styles,
}: {
  props: ChartProps;
  styles: SeriesStyle[];
}): React.JSX.Element {
  return (
    <View className="flex-row flex-wrap gap-x-4 gap-y-1">
      {props.series.map(({ name }, index) => (
        <View key={seriesKey(index)} className="flex-row items-center gap-1.5">
          <View
            className="size-2.5"
            style={{
              borderRadius: swatchCorner,
              backgroundColor: styles[index]?.color,
            }}
          />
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
    <View aria-hidden className="gap-2" testID={chartHeading}>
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
