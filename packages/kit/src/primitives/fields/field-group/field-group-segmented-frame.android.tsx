import { Column } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { FieldGroupContent } from './field-group-content.android';
import { FieldGroupContent as HostedContent } from './field-group-content.native';
import type { SegmentedFrameProps } from './field-group-segmented-frame';

const full = [fillMaxWidth()];

// Measure alongside the row so switching to the native menu leaves the same width available for measurement.
export function SegmentedFrame({
  measurement,
  control,
  menu,
}: SegmentedFrameProps): ReactElement {
  return (
    <Column modifiers={full}>
      <HostedContent>
        <View className="h-0 px-4" aria-hidden>
          {measurement}
        </View>
      </HostedContent>
      {menu ?? <FieldGroupContent>{control}</FieldGroupContent>}
    </Column>
  );
}
