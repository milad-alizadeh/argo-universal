import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface SpinProps {
  // Turns while true; upright otherwise. The caller decides, from its own status and Reduce Motion.
  spinning: boolean;
  children: ReactNode;
  // The box it turns about; its centre is the turn's.
  style?: StyleProp<ViewStyle>;
}

// One turn every three seconds: a slow mark that something is running, not a loading spinner.
export const spinPeriodMilliseconds = 3000;
