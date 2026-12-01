import type { ReactElement } from 'react';
import { View } from 'react-native';
import { OrbBoundary } from '../orb/orb-boundary';
import { RimLightLoader } from './rim-light-loader';
import type { RimLightProps } from './rim-light-props';

/*
 * A light on the edge of the box it is laid over: a hairline at rest, a point that travels round the edge while a
 * light is on, or one steady colour. It fills its parent and takes no touches. A window that cannot draw it shows
 * nothing in its place.
 */
export function RimLight({
  accessibilityLabel,
  ...props
}: RimLightProps): ReactElement {
  return (
    <View
      className="absolute inset-0"
      pointerEvents="none"
      role={accessibilityLabel ? 'img' : undefined}
      accessibilityLabel={accessibilityLabel}
      aria-hidden={!accessibilityLabel}
    >
      <OrbBoundary fallback={null}>
        <RimLightLoader {...props} />
      </OrbBoundary>
    </View>
  );
}
