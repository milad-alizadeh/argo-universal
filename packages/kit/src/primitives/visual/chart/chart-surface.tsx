import type { ReactNode } from 'react';
import type { ChartExplicitSize } from 'victory-native';

export type ChartLayout =
  | { explicitSize: ChartExplicitSize; headless: true }
  | { headless?: false };

export interface ChartSurfaceProps {
  still?: boolean;
  children: (layout: ChartLayout) => ReactNode;
}

export function ChartSurface({
  children,
}: ChartSurfaceProps): React.JSX.Element {
  return <>{children({})}</>;
}
