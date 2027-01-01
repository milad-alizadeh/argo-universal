import { useState, type ReactElement } from 'react';
import { Platform, View } from 'react-native';
import { Icon, IconSlot } from '#primitives/content/icon';
import { Text } from '#primitives/content/text';
import {
  SegmentedControl,
  type SegmentedControlProps,
} from '#primitives/controls/segmented-control';
import { FieldPicker } from '#primitives/fields/field-picker';
import { rowGlyphSize } from '../../../symbols/row-glyph';
import { segmentedLabelSize } from '../../controls/segmented-control/segmented-control-props';
import type { FieldGroupKitProps } from '../../kit-props';
import { SegmentedFrame } from './field-group-segmented-frame';

type Props = Pick<
  SegmentedControlProps,
  'options' | 'value' | 'onValueChange' | 'disabled'
> &
  Pick<FieldGroupKitProps<'FieldGroup.Picker'>, 'title' | 'leading'>;

const androidSegmentLimit = 5;

export function FieldGroupSegmented(props: Props): ReactElement {
  if (Platform.OS === 'android' && props.options.length > androidSegmentLimit)
    return <MenuPicker {...props} />;

  return (
    <MeasuredSegments
      key={JSON.stringify(props.options.map(({ label }) => label))}
      {...props}
    />
  );
}

function MenuPicker(props: Props): ReactElement {
  return <FieldPicker {...props} presentation="menu" />;
}

function MeasuredSegments({ title, leading, ...props }: Props): ReactElement {
  const [width, setWidth] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const labels = props.options.map(({ value }) => widths[value]);
  const fit = fitSegments(width, labels);

  return (
    <SegmentedFrame
      measurement={
        <MeasureLabels
          {...props}
          setWidth={setWidth}
          record={(value, width) => {
            setWidths((current) =>
              current[value] === width
                ? current
                : { ...current, [value]: width },
            );
          }}
        />
      }
      menu={
        fit === 'menu' ? (
          <MenuPicker title={title} leading={leading} {...props} />
        ) : undefined
      }
      control={
        <View className="gap-2 py-1">
          <SegmentedTitle title={title} leading={leading} />
          {fit && fit !== 'menu' && (
            <SegmentedControl {...props} label={title} sizing={fit} />
          )}
        </View>
      }
    />
  );
}

/*
 * The icon and gap a FieldGroup row leads with, drawn in React Native beside the segments. It takes no row lane:
 * React Native fits an SF Symbol inside its size, so the whole slot matches the SwiftUI rows around it, whose Label
 * keeps a 16pt gap.
 */
function SegmentedTitle(props: Pick<Props, 'title' | 'leading'>): ReactElement {
  return (
    <View className="flex-row items-center gap-3 ios:gap-4">
      {props.leading && (
        <IconSlot size={rowGlyphSize}>
          <Icon name={props.leading} />
        </IconSlot>
      )}
      <Text>{props.title}</Text>
    </View>
  );
}

type MeasureProps = Pick<Props, 'options'> & {
  setWidth: (width: number) => void;
  record: (value: string, width: number) => void;
};

function MeasureLabels(props: MeasureProps): ReactElement {
  return (
    <View onLayout={(event) => props.setWidth(event.nativeEvent.layout.width)}>
      <View
        className="absolute left-0 top-0 items-start opacity-0"
        style={measurementStyle}
        pointerEvents="none"
        aria-hidden
      >
        {props.options.map(({ value, label }) => (
          <Text
            key={value}
            role="control"
            style={labelFont}
            numberOfLines={1}
            onLayout={(event) =>
              props.record(value, event.nativeEvent.layout.width)
            }
          >
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const measurementStyle = { width: 4096 };

const labelFont = { fontSize: segmentedLabelSize, fontWeight: '500' } as const;

// Material reserves 12 dp at each edge and an 18 dp check plus an 8 dp gap, even when the segment is unselected.
const androidChrome = 50;

const regularChrome = 16;

const trackPadding = 4;

function fitSegments(
  width: number,
  labels: (number | undefined)[],
): SegmentedControlProps['sizing'] | 'menu' {
  if (!width || labels.some((label) => label === undefined)) return undefined;

  const android = Platform.OS === 'android';
  const chrome = android ? androidChrome : regularChrome;
  const widths = labels.map((label) => Math.ceil(label ?? 0) + chrome);
  // Compose overlaps neighbouring borders by 1 dp. The other platforms have track padding.
  const track = android ? 1 - widths.length : trackPadding;
  const equal = Math.max(...widths) * widths.length + track;

  if (equal <= width) return 'equal';

  if (Platform.OS !== 'web') return 'menu';

  const intrinsic = widths.reduce((total, segment) => total + segment, track);

  return intrinsic <= width ? 'intrinsic' : 'menu';
}
