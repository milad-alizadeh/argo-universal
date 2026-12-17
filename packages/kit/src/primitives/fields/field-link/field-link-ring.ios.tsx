import { Gauge } from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  frame,
  gaugeStyle,
  scaleEffect,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { useNativeTheme } from '#kit/native-theme';
import type { FieldLinkRing as Ring } from './field-link-props';
import { ringColor, ringShare } from './field-link-ring-values';

// SwiftUI's capacity gauge is drawn at a complication's size; scaled to a row glyph's, its frame holds that size.
const accessoryPoints = 58;

const ringPoints = 22;

const ringModifiers = [
  gaugeStyle('circularCapacity'),
  scaleEffect(ringPoints / accessoryPoints),
  frame({ width: ringPoints, height: ringPoints }),
  accessibilityHidden(true),
];

/*
 * iOS draws SwiftUI's capacity Gauge, Android Material's indicator and the web an SVG ring, so each looks native
 * (ADR-0020). The system capacity ring is tinted in the foreground or red; the row's label already reads the value.
 */
export function FieldLinkRing({ ring }: { ring: Ring }): ReactElement {
  const color = ringColor(ring, useNativeTheme().colors);

  return (
    <Gauge
      value={ringShare(ring)}
      modifiers={[...ringModifiers, ...(color ? [tint(color)] : [])]}
    />
  );
}
