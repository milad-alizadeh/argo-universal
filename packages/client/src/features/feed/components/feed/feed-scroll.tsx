import {
  LegendList,
  type LegendListProps,
  type LegendListRef,
  type LegendListRenderItemProps,
} from '@legendapp/list/react-native';
import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import { listTestIdProps } from '@repo/kit/list-test-id';
import {
  ScrollFadeFrame,
  useScrollFadeList,
} from '@repo/kit/scroll-fade/scroll-fade-list';
import { useScrollEndGap } from '@repo/kit/scroll-surface';
import type * as React from 'react';
import { type RefObject, useCallback } from 'react';
import { Platform, View } from 'react-native';
import { useFeedEndClearance } from '#lib/product/composer-cover';
import { useFeedFade, useFeedTopGap } from '#lib/product/feed-fade';
import { SessionColumn } from '#lib/product/session-column';
import { feedRowViewability } from '../feed-row-visibility';
import {
  LimitReachedNotice,
  type LimitReachedNoticeProps,
} from '../limit-reached/limit-reached-notice';
import type { FeedEntry } from './feed-entry';
import type { FeedOpening } from './feed-opening';
import { type EntryDrawing, FeedRow } from './feed-row';
import {
  androidRowType,
  type FeedRowData,
  rowKey,
  rowType,
} from './feed-row-data';
import { LoadingEarlier } from './loading-earlier';
import { useFeedOnScroll } from './use-feed-position-save';
import { useFeedRowData } from './use-feed-row-data';
import { useFeedRowSize } from './use-feed-row-size';
import { type Pinning, usePinnedPrompt } from './use-pinned-prompt';

// In screens from the end: only a reader at the very end follows the Composer.
const followThreshold = 0.02;

/*
 * In screens from the end: a reader this close to the end has it on screen, for Jump to latest. It is wider than a
 * line of text, so the end still reads as on screen in the frame between a row growing and the list following it: at
 * 0.02 (about 16pt on a phone) each new line can hide the end for a frame on iOS and Android, so Jump to latest blinks.
 * The follow keeps the narrow threshold: at 0.1, a page of older rows landing above a reader moved their row (e2e,
 * feed/history.feature).
 */
const endThreshold = 0.1;

/*
 * A Feed read without a Composer, as a Subagent's is, can sit in a sheet sized by its content, so its list is in
 * the flow of its frame and takes its rows' height. Any other Feed fills its Screen, as the fade's list does.
 */
const inFlow = { style: { flex: 1, minWidth: '100%' } } as const;

/*
 * In screens from the top: older rows load this far ahead of the reader. Reading back at two screens a second on a
 * phone, a page that takes 400 ms lands with about 2.3 screens still above the reader; at 2 it landed with 1.3.
 */
const startThreshold = 3;

/*
 * What a row that has not been measured is worth. The recorded Feeds average 138px a row on a phone and
 * 91px in the 800px column of a wide window. The native App is drawn on phones, so it takes the phone's
 * average (a tablet's wider column measures shorter rows and corrects as they measure). On web,
 * start close to compact history rows: a long history on web measured 20–56px per row, with a
 * median of 32px. Leaving room above that median still provisions the pool for a burst of short rows.
 * Each kind takes its own measured average after that.
 */
const nativeEstimatedRowHeight = 138;

const webEstimatedRowHeight = 40;

// A fast fling can cross 6,000 points before the list draws again. Keep two such steps ready on iOS.
const iosDrawDistance = 12_000;

const androidDrawDistance = 6_400;

const webDrawDistance = 800;

// Under iOS 26's transparent header, the Feed starts below it and scrolls on under the glass.
const nativeProps = {
  estimatedItemSize: nativeEstimatedRowHeight,
  contentInsetAdjustmentBehavior: 'automatic',
} as const;

// Dragging the Feed takes the keyboard down: with the finger on iOS, at once on Android. Web's list is a plain element, which takes neither.
const platformProps = Platform.select({
  ios: {
    ...nativeProps,
    drawDistance: iosDrawDistance,
    getItemType: rowType,
    viewabilityConfig: feedRowViewability,
    keyboardDismissMode: 'interactive',
  },
  android: {
    ...nativeProps,
    drawDistance: androidDrawDistance,
    getItemType: androidRowType,
    decelerationRate: 'fast',
    keyboardDismissMode: 'on-drag',
  },
  default: {
    estimatedItemSize: webEstimatedRowHeight,
    drawDistance: webDrawDistance,
    getItemType: rowType,
  },
} as const);

/*
 * Every prop here is Legend List's own. The list holds the Feed's position itself, the same way whatever the reader
 * or the Turn is doing: it follows its end at once while the reader is there (`maintainScrollAtEnd`), and keeps the
 * reader's place as rows above them page in or measure (`maintainVisibleContentPosition`). A Prompt that arrives
 * while the reader is at the end keeps room below it (`anchoredEndSpace`, use-pinned-prompt.ts), so its answer writes
 * into that room and the Feed does not scroll as it streams. The Feed corrects nothing, and scrolls only to bring a
 * Prompt into place and when the reader presses Jump to latest.
 */
const feedListProps = {
  ...listTestIdProps('feed-scroll'),
  keyExtractor: rowKey,
  recycleItems: true,
  maintainScrollAtEndThreshold: followThreshold,
  // Legend List's `isNearEnd` is within this of the end, which is what Jump to latest reads.
  onEndReachedThreshold: endThreshold,
  maintainVisibleContentPosition: true,
  // Page in older rows before the reader reaches the start.
  onStartReachedThreshold: startThreshold,
  ...platformProps,
} satisfies Partial<LegendListProps<FeedRowData>>;

/*
 * While a Prompt is pinned or a Turn runs, the Feed follows its end only as the view and the Composer below it change
 * size: streamed text and new rows never scroll it. They grow into the room kept below the prompt, then on below the view, where
 * Jump to latest offers them, as ChatGPT's and v0's phone apps do.
 */
const followComposer = { on: { layout: true, footerLayout: true } } as const;

/*
 * In a settled Session with no Prompt pinned, the Feed also follows rows that measure after it opens, so it ends above the
 * Composer (#1811). It follows once a row has measured, never on the data change that adds it: on a data change a new
 * row is only Legend's estimate (138pt on a phone), so the list scrolled that far and then back by the difference
 * when the row measured (iOS Simulator, ConversationReplay).
 */
const followLoadedRows = {
  on: { ...followComposer.on, itemLayout: true },
} as const;

const isLive = ({ entry }: FeedRowData): boolean =>
  entry.type === 'live_header';

/*
 * A Prompt whose answer outgrew its room never goes back to following loaded rows: the list sits at its end as the room
 * empties, so following rows from there would scroll with every later line of the answer and push the Prompt out of view.
 */
function endFollowing(
  opensAtStart: boolean | undefined,
  pinning: Pinning,
  rows: readonly FeedRowData[],
): LegendListProps<FeedRowData>['maintainScrollAtEnd'] {
  if (opensAtStart) return false;

  return pinning.space || pinning.letGo || rows.some(isLive)
    ? followComposer
    : followLoadedRows;
}

// SessionColumn owns each row's side gutter, and the footer clears the Composer, so the content adds neither.
const contentStyle = { paddingBottom: 0 } as const;

// The Feed's rows start a little below the header. The line saying older rows are loading takes no height, so showing it never moves them.
function FeedStart({ loading }: { loading: boolean }): React.JSX.Element {
  return (
    <View className="pt-4 wide:pt-6">
      <LoadingEarlier loading={loading} />
    </View>
  );
}

// Clears whatever of the Composer covers the Feed's end, and the pill above it, then the clear space a sheet around the Feed asks for.
function FeedEnd(): React.JSX.Element {
  const { endSpace } = useFeedEndClearance();
  const sheetGap = useScrollEndGap();

  return <View style={{ height: endSpace + Math.max(0, sheetGap) }} />;
}

const feedEnd = <FeedEnd />;

// The Feed's end: the limit Notice in the Session's column, when the Agent is out of credit, then the clearance.
function feedFooter(
  limitReached: LimitReachedNoticeProps | undefined,
): React.JSX.Element {
  if (!limitReached) return feedEnd;

  return (
    <>
      <SessionColumn className="pt-6">
        <LimitReachedNotice {...limitReached} />
      </SessionColumn>
      {feedEnd}
    </>
  );
}

type RenderRow = (
  row: LegendListRenderItemProps<FeedRowData>,
) => React.JSX.Element;

function useRenderRow({
  imageUrl,
  now,
  onOpenSubagent,
}: EntryDrawing): RenderRow {
  return useCallback(
    ({ item }) => (
      <FeedRow
        {...item}
        imageUrl={imageUrl}
        now={now}
        onOpenSubagent={onOpenSubagent}
      />
    ),
    [imageUrl, now, onOpenSubagent],
  );
}

export interface FeedScrollProps extends EntryDrawing {
  list: RefObject<LegendListRef | null>;
  entries: FeedEntry[];
  // Where the list opens, as Legend List's own opening props.
  opening: FeedOpening;
  onStartReached: () => void;
  // Older rows are paging in above.
  loadingOlder: boolean;
  // Whether the reader is at the Feed's end, where its bottom fade is shallower.
  atEnd: boolean;
  // The Feed does not follow its end, for a Feed read without a Composer.
  opensAtStart?: boolean;
  alignItemsAtEnd?: boolean;
  sessionId?: string;
  // Drawn after the last row while the Session's Agent is out of credit.
  limitReached?: LimitReachedNoticeProps;
}

function useFeedList(props: FeedScrollProps): LegendListProps<FeedRowData> {
  const headerHeight = useFloatingHeaderHeight();

  // A Feed read without a Composer, or a Session row's preview, sits under no header and pins no Prompt.
  const withoutComposer = props.opensAtStart || props.alignItemsAtEnd;

  const topInset = withoutComposer ? 0 : headerHeight;

  const data = useFeedRowData(props.entries);

  const pinned = usePinnedPrompt(props.list, data, {
    offset: topInset + useFeedTopGap(),
    atEnd: props.atEnd,
    opensAway: props.opening.initialScrollIndex !== undefined,
  });

  const pinning: Pinning = withoutComposer
    ? { space: undefined, letGo: false }
    : pinned;

  return {
    ...feedListProps,
    ...props.opening,
    ...(props.opensAtStart ? inFlow : null),
    ...(topInset > 0 ? { contentInsetAdjustmentBehavior: 'never' } : null),
    data,
    renderItem: useRenderRow(props),
    getFixedItemSize: useFeedRowSize(),
    maintainScrollAtEnd: endFollowing(props.opensAtStart, pinning, data),
    anchoredEndSpace: pinning.space,
    alignItemsAtEnd: props.alignItemsAtEnd ?? false,
    onStartReached: props.onStartReached,
    onScroll: useFeedOnScroll(props.sessionId, props.list),
    // Legend List includes content padding in both its opening offset and its saved reading place.
    contentContainerStyle:
      topInset > 0 ? { ...contentStyle, paddingTop: topInset } : contentStyle,
    ListHeaderComponent: <FeedStart loading={props.loadingOlder} />,
    ListFooterComponent: feedFooter(props.limitReached),
  };
}

/*
 * The Feed draws Legend List itself, inside the frame that fades its edges. The view around them fills the Feed's
 * space, so the list takes the pane's width again after the pane narrows and comes back. On a wide window
 * `feed-scrollbar` keeps the web scrollbar drawn while the Feed can scroll, rather than only while it moves.
 */
export function FeedScroll(props: FeedScrollProps): React.JSX.Element {
  const { list } = props;
  const listProps = useFeedList(props);
  const fadeOptions = useFeedFade(props.atEnd);
  const fade = useScrollFadeList(list, { ...listProps, ...fadeOptions });

  return (
    <View className="feed-scrollbar min-h-0 flex-1">
      <ScrollFadeFrame {...fade.frame}>
        <LegendList ref={list} {...fade.list} />
      </ScrollFadeFrame>
    </View>
  );
}
