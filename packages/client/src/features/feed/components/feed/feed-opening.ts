import type { LegendListProps } from '@legendapp/list/react-native';
import { type FeedEntry, entryKey } from './feed-entry';
import { type FeedAnchor, scrollMemory } from './feed-scroll-memory';

// Where the list opens, as Legend List's own opening props.
export type FeedOpening = Pick<
  LegendListProps<unknown>,
  'initialScrollAtEnd' | 'initialScrollIndex'
>;

const atEnd: FeedOpening = { initialScrollAtEnd: true };

const atStart: FeedOpening = {};

// The remembered row, at the place in the view the reader left it, when it is among the rows held.
function atAnchor(
  entries: readonly FeedEntry[],
  anchor: FeedAnchor | null,
): FeedOpening | undefined {
  if (!anchor) return undefined;
  const index = entries.findIndex((entry) => entryKey(entry) === anchor.key);

  return index < 0
    ? undefined
    : { initialScrollIndex: { index, viewOffset: -anchor.offset } };
}

interface OpeningInput {
  entries: readonly FeedEntry[];
  opensAtStart?: boolean;
  sessionId?: string;
}

/*
 * A Feed read without a Composer opens on its first row. Any other opens where the reader left it, when that row is
 * among the rows held, and at its end otherwise. The list places itself from these props; the Feed scrolls it only
 * to bring a Prompt into place (use-pinned-prompt.ts) and when the reader presses Jump to latest.
 */
export function feedOpening({
  entries,
  opensAtStart,
  sessionId,
}: OpeningInput): FeedOpening {
  if (opensAtStart) return atStart;
  const anchor = sessionId ? scrollMemory.read(sessionId) : null;

  return atAnchor(entries, anchor) ?? atEnd;
}
