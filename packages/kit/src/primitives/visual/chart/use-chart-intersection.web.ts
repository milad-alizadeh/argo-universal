import { useViewportIntersection } from '../../../use-viewport-intersection';
import type { ChartIntersection } from './use-chart-intersection';

export function useChartIntersection(): ChartIntersection {
  // An edge touching the viewport has zero area and needs no drawing slot.
  return useViewportIntersection(Number.EPSILON);
}
