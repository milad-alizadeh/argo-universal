import type * as React from 'react';
import { View } from 'react-native';
import { Lamp } from './undertone-lamp';
import type { UndertoneProps } from './undertone-props';

/*
 * A soft light under a surface's bottom edge: a wide wash, and a brighter core under the end the sound comes from.
 * It lies along the bottom of its parent and behind whatever the parent draws after it, and reaches past the
 * parent's sides and below it, so the parent must not clip. Each tone has a lamp, so one fades out as the other fades in.
 */
export function Undertone({
  light,
  level,
  wide = false,
}: UndertoneProps): React.JSX.Element {
  return (
    <View
      testID="undertone"
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-x-0 bottom-0 h-0"
    >
      <Lamp tone="speech" light={light} level={level} wide={wide} />
      <Lamp tone="info" light={light} level={level} wide={wide} />
    </View>
  );
}
