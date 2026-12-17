import { CircularProgressIndicator } from '@expo/ui/jetpack-compose';
import { size } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactElement } from 'react';
import { useNativeTheme } from '#kit/native-theme';
import type { FieldLinkRing as Ring } from './field-link-props';
import { ringColor, ringShare } from './field-link-ring-values';

const ringDp = 20;

const strokeDp = 2.5;

const ringModifiers = [size(ringDp, ringDp)];

// Material's determinate circular indicator, in the foreground or red; the row's label already reads the value.
export function FieldLinkRing({ ring }: { ring: Ring }): ReactElement {
  const colors = useNativeTheme().colors;

  return (
    <CircularProgressIndicator
      progress={ringShare(ring)}
      color={ringColor(ring, colors)}
      trackColor={colors.border}
      strokeWidth={strokeDp}
      strokeCap="round"
      modifiers={ringModifiers}
    />
  );
}
