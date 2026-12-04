import type { ContentBlock } from '@repo/contracts';
import type { FeedViewItem } from '../view/feed-view';
import { type FeedRow, isMessage } from '../view/message-row';
import { turnEndNotice } from './turn-end/turn-end-notice';

// Items the Feed draws whatever they hold; a row draws by its update (`drawsRow`).
const drawnItemTypes: Record<
  Exclude<FeedViewItem['type'], 'row' | 'turn_end'>,
  boolean
> = {
  child_reply: true,
  parent_result: true,
  group: true,
  exploration: true,
  subagent: true,
  started_sessions: true,
  delegated: true,
  tool_call: true,
  thought: false,
};

const drawnRows = new Set<string>(['notice', 'compaction_update']);

const isBlankText = (block: ContentBlock): boolean =>
  block.type === 'text' && block.text.trim() === '';

const hasVisibleContent = (
  row: Extract<FeedRow, { content: unknown }>,
): boolean => row.content.some((block) => !isBlankText(block));

/*
 * A message of nothing but blank text draws nothing, and the Feed's space sits between what is
 * drawn, so it is left out rather than leaving a gap. One still streaming draws its caret.
 */
const drawsMessage = (row: Extract<FeedRow, { content: unknown }>): boolean =>
  row.state === 'open' || hasVisibleContent(row);

// A row draws by its update: a Notice and a Compaction always, a message when it holds anything to see.
const drawsRow = (row: FeedRow): boolean =>
  isMessage(row) ? drawsMessage(row) : drawnRows.has(row.sessionUpdate);

// Whether the Feed draws anything for an item yet.
export function isDrawnFeedItem(item: FeedViewItem): boolean {
  if (item.type === 'row') return drawsRow(item.row);

  if (item.type === 'turn_end') return turnEndNotice(item.end) !== null;

  return drawnItemTypes[item.type];
}

const isBlankMessage = (item: FeedViewItem): boolean =>
  item.type === 'row' && isMessage(item.row) && !hasVisibleContent(item.row);

// The items the Feed draws; only the newest can hold a caret, so an open blank message before it has nothing to show.
export function drawnFeedItems(items: readonly FeedViewItem[]): FeedViewItem[] {
  const drawn = items.filter(isDrawnFeedItem);

  const lastTurnItem = drawn.findLastIndex(({ type }) => type !== 'delegated');

  return drawn.filter(
    (item, index) => index === lastTurnItem || !isBlankMessage(item),
  );
}
