import type { ListVisibility } from './list-visibility';

const visible = { visible: true };

/** Native cells use the List's viewability indices. */
export function useTileIntersection(): Partial<ListVisibility> {
  return visible;
}
