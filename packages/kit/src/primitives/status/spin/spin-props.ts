import type { ReactNode } from 'react';
import type { IconSizeValue } from '../../../symbols/icon-size';

export interface SpinProps {
  // Turns while true; upright otherwise. The caller decides, from its own status and Reduce Motion.
  spinning: boolean;
  children: ReactNode;
  // The icon box it turns about, as the icon it holds; its centre is the turn's.
  size: IconSizeValue;
}
