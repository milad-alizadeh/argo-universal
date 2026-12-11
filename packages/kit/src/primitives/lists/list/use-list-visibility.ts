import { useViewportIntersection } from '../../../use-viewport-intersection';
import type { ListVisibility } from './list-visibility';

export function useListVisibility(): ListVisibility {
  return useViewportIntersection();
}
