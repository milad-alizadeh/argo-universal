import {
  LegendList,
  type LegendListProps,
  type LegendListRef,
} from '@legendapp/list/react-native';
import type { ReactNode, Ref } from 'react';

type ListProps<T> = LegendListProps<T> & { ref: Ref<LegendListRef> };

/*
 * Native measures rows by layout, which an ancestor's transform does not change, so nothing is measured again.
 *
 * Sticky headers are Legend List's own, from `stickyHeaderIndices` on its plain build: it moves a stuck header with a
 * native-driven interpolation of the scroll, in the same frame as the rows under it. Its Reanimated build moved them
 * from a scroll offset the UI thread read a frame late, so a header shook against its rows on a fast scroll.
 */
export function MeasuredLegendList<T>(props: ListProps<T>): ReactNode {
  return <LegendList {...props} />;
}
