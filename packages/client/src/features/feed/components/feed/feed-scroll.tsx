import type { LegendListRef } from '@legendapp/list/react-native';
import { type ListProps } from '@repo/kit/primitives/lists/list';
import type * as React from 'react';
import { type RefObject, useCallback } from 'react';
import { Platform } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { useFeedFade } from '#lib/product/feed-fade';
import { feedRowViewability } from '../feed-row-visibility';
import type { FeedEntry } from './feed-entry';
import { type EntryDrawing, FeedRow, type RowMotion } from './feed-row';
import {
  androidRowType,
  type FeedRowData,
  rowKey,
  rowType,
} from './feed-row-data';
import { DrawFeedScroll, useFeedOnScroll } from './feed-scroll-drawing';
import { LoadingEarlier } from './loading-earlier';
import { useCollapsibleMotion } from './use-collapsible-motion';
import { useFeedAnchors } from './use-feed-anchors';
import { useFeedRowData } from './use-feed-row-data';
import { useFeedRowSize } from './use-feed-row-size';

// In screens from the end: only a reader at the very end is at the end, and follows the Composer.
const endThreshold = 0.02;

// In screens from the top: older rows load this far ahead of the reader.
const startThreshold = 2;

/*
 * What a row that has not been measured is worth. The recorded Feeds average 138px a row on a phone and
 * 91px in the 800px column of a wide window. The native App is drawn on phones, so it takes the phone's
 * average (a tablet's wider column measures shorter rows and corrects as they measure); web keeps a
 * number between the two. The kit takes only one number, and a feature does not read the size class. It
 * only places rows above the opening view; each kind takes its own measured average after that.
 */
const nativeEstimatedRowHeight = 138;

const webEstimatedRowHeight = 112;

const estimatedRowHeight =
  Platform.OS === 'web' ? webEstimatedRowHeight : nativeEstimatedRowHeight;

// Keep rows ready for a reversal while limiting how many mount in a fling frame.
const nativeDrawDistance = 1600;

// Until the list has settled it draws about a screen and a half; the rest of the distance is added after.
const openingDrawDistance = 600;

const webOpeningDrawDistance = 400;

// Dragging the Feed takes the keyboard down: with the finger on iOS, at once on Android. Web's list is a plain element, which takes neither.
const keyboardProps = Platform.select({
  ios: {
    // Under iOS 26's transparent header, the Feed starts below it and scrolls on under the glass.
    contentInsetAdjustmentBehavior: 'automatic',
    keyboardDismissMode: 'interactive',
    keyboardShouldPersistTaps: 'handled',
  },
  android: {
    keyboardDismissMode: 'on-drag',
    keyboardShouldPersistTaps: 'handled',
  },
  default: {},
} as const);

// What the Feed's list takes whatever the Session draws.
export const feedListProps = {
  testID: 'feed-scroll',
  // SessionColumn owns each row's side gutter; the generic List adds none.
  padding: 0,
  paddingBottom: 0,
  paddingTop: { compact: 4, wide: 6 },
  keyExtractor: rowKey,
  estimatedItemSize: estimatedRowHeight,
  // Each kind keeps its own average size, so a row not yet measured lands near its real place.
  getItemType: rowType,
  recycleItems: true,
  maintainScrollAtEndThreshold: endThreshold,
  // Page in older rows before the reader reaches the start.
  onStartReachedThreshold: startThreshold,
  ...Platform.select({
    android: {
      drawDistance: nativeDrawDistance,
      decelerationRate: 'fast' as const,
      getItemType: androidRowType,
    },
    ios: {
      drawDistance: nativeDrawDistance,
      viewabilityConfig: feedRowViewability,
    },
    default: { drawDistance: 800 },
  }),
  ...keyboardProps,
} satisfies Partial<ListProps<FeedRowData>>;

type RenderEntry = (row: FeedRowData) => React.JSX.Element;

// What a row needs to draw itself: its content and the motion it reports.
type RowDrawing = EntryDrawing & RowMotion;

const drawRow = (row: FeedRowData, drawing: RowDrawing): React.JSX.Element => (
  <FeedRow {...row} {...drawing} />
);

function useRenderEntry({
  imageUrl,
  now,
  onOpenSubagent,
  onMotionChange,
  onGrow,
}: RowDrawing): RenderEntry {
  return useCallback(
    (row: FeedRowData) =>
      drawRow(row, { imageUrl, now, onOpenSubagent, onMotionChange, onGrow }),
    [imageUrl, now, onOpenSubagent, onMotionChange, onGrow],
  );
}

type ListRef = RefObject<LegendListRef | null>;

export interface FeedScrollProps extends EntryDrawing {
  list: ListRef;
  entries: FeedEntry[];
  initialIndex: number;
  // The list has placed its opening rows: older history may be asked for and the full draw distance applies.
  settled: boolean;
  onReady: () => void;
  turnRunning: boolean;
  conversationActive?: boolean;
  onStartReached: () => void;
  // Older rows are paging in above.
  loadingOlder: boolean;
  // Whether the reader is at the Feed's end, where its bottom fade is shallower.
  atEnd: boolean;
  // The Feed does not follow its end, for a Feed read without a Composer.
  opensAtStart?: boolean;
  sessionId?: string;
}

export type FeedListProps = Pick<
  Extract<ListProps<FeedRowData>, { items: readonly FeedRowData[] }>,
  | 'items'
  | 'renderItem'
  | 'getFixedItemSize'
  | 'initialScrollIndex'
  | 'initialScrollAtEnd'
  | 'renderScrollComponent'
  | 'maintainScrollAtEnd'
  | 'maintainVisibleContentPosition'
  | 'alignItemsAtEnd'
  | 'onStartReached'
  | 'onReady'
  | 'drawDistance'
  | 'endContent'
  | 'header'
>;

function useFeedListProps(input: FeedScrollProps): FeedListProps {
  const { list, entries, ...props } = input;
  const motion = useCollapsibleMotion(list);
  const items = useFeedRowData(entries);
  const anchors = useFeedAnchors(input);
  const wide = useContentWide();

  return {
    items,
    getFixedItemSize: useFeedRowSize(),
    renderItem: useRenderEntry({ ...props, ...motion }),
    ...getInitialScrollProps(props),
    ...anchors,
    // Older rows are not asked for while the list is still placing the rows it opened on.
    onStartReached: props.settled ? props.onStartReached : undefined,
    onReady: props.onReady,
    ...settledDrawDistance(props.settled, wide),
    header: <LoadingEarlier loading={props.loadingOlder} />,
  };
}

// Fewer rows draw while the list opens; the rest are added once it has settled.
const settledDrawDistance = (
  settled: boolean,
  wide: boolean,
): Pick<FeedListProps, 'drawDistance'> =>
  settled || (Platform.OS === 'web' && !wide)
    ? {}
    : {
        drawDistance:
          Platform.OS === 'web' ? webOpeningDrawDistance : openingDrawDistance,
      };

// On iOS, opening at the end lays out the last row and the Composer clearance together.
function getInitialScrollProps({
  initialIndex,
  opensAtStart,
}: Pick<FeedScrollProps, 'initialIndex' | 'opensAtStart'>): Pick<
  FeedListProps,
  'initialScrollIndex' | 'initialScrollAtEnd'
> {
  return Platform.OS === 'ios' && !opensAtStart
    ? { initialScrollAtEnd: true }
    : { initialScrollIndex: initialIndex };
}

export function FeedScroll(props: FeedScrollProps): React.JSX.Element {
  const { list, atEnd, sessionId } = props;
  const listProps = useFeedListProps(props);
  const onScroll = useFeedOnScroll(sessionId, list);

  const drawing = {
    base: feedListProps,
    list,
    listProps,
    fade: useFeedFade(atEnd),
    onScroll,
  };

  return <DrawFeedScroll {...drawing} />;
}
