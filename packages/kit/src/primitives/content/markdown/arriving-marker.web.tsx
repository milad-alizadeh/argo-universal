import type * as React from 'react';
import { View } from 'react-native';
import { cn } from '#kit/utils';
import { arrivingFadeClassName } from './arriving-run.web';

interface ArrivingMarkerProps {
  // Set when the item arrived while its message streamed: the marker fades in with the item's first words.
  arriving: boolean;
  children: React.ReactNode;
}

export function ArrivingMarker({
  arriving,
  children,
}: ArrivingMarkerProps): React.JSX.Element {
  return (
    <View className={cn('shrink-0', arriving && arrivingFadeClassName)}>
      {children}
    </View>
  );
}
