// Universal Picker exposes menu selection only; SwiftUI owns the segmented drawing and disabled options.
import { Picker, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  disabled,
  font,
  pickerStyle,
  tag,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  segmentedLabelSize,
  segmentTitle,
  type SegmentedControlProps,
  type SegmentOption,
} from './segmented-control-props';

export function SegmentedControlDrawing(
  props: SegmentedControlProps,
): ReactElement {
  const { fontScale } = useWindowDimensions();
  const labelSize = props.sizing ? segmentedLabelSize * fontScale : undefined;

  return (
    <Picker {...pickerProps(props)}>
      {props.options.map((option) => (
        <Option key={option.value} {...option} labelSize={labelSize} />
      ))}
    </Picker>
  );
}

const pickerProps = (
  props: SegmentedControlProps,
): React.ComponentProps<typeof Picker<string>> => ({
  label: props.label,
  selection: props.value,
  onSelectionChange: props.onValueChange,
  modifiers: [
    pickerStyle('segmented'),
    accessibilityLabel(props.label),
    disabled(props.disabled === true),
  ],
});

function Option(props: SegmentOption & { labelSize?: number }): ReactElement {
  return (
    <Text
      modifiers={[
        tag(props.value),
        disabled(props.disabled === true),
        ...(props.labelSize
          ? [font({ size: props.labelSize, weight: 'medium' })]
          : []),
      ]}
    >
      {segmentTitle(props)}
    </Text>
  );
}
