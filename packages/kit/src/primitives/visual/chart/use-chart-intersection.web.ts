import { useViewportIntersection } from '../../../use-viewport-intersection';
import type { ChartIntersection } from './use-chart-intersection';

export function useChartIntersection(tile: boolean): ChartIntersection {
  // An edge touching the viewport has zero area and needs no drawing slot.
  const intersection = useViewportIntersection(Number.EPSILON);

  return tile ? intersection : {};
}
