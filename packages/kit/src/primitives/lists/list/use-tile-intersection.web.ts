import type { ListVisibility } from './list-visibility';
import { useListVisibility } from './use-list-visibility';

// Use the cell's clipped browser bounds, including when a grid row moves past the viewport.
export function useTileIntersection(): ListVisibility {
  return useListVisibility();
}
