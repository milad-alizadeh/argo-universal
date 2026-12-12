import { useEffect, useRef } from 'react';
import type { FeedViewItem } from '#features/feed';
import {
  playSessionHaptic,
  type SessionMoment,
  turnEndMoment,
} from '../../../lib/product/haptics/session-haptics';

type TurnEnding = Extract<FeedViewItem, { type: 'turn_end' }>;

// The newest Turn ending a Session's Feed holds, if any. Earlier pages only add older endings.
const lastEnding = (items: readonly FeedViewItem[]): TurnEnding | undefined =>
  items.findLast((item): item is TurnEnding => item.type === 'turn_end');

// The Turn ending last seen in one Session's Feed (`null` when it had none), and whether the person has watched a Turn run since.
export interface SeenEnding {
  sessionId: string;
  rowId: string | null;
  watched: boolean;
}

// What the person can see of the Session at one read.
export interface EndingWatch {
  sessionId: string;
  // The page is focused, the App in front, and not a long-press preview.
  shown: boolean;
  // A Turn runs in the Session.
  running: boolean;
}

export interface EndingRead {
  seen: SeenEnding;
  // The haptic to play for a Turn that ended since the last read, while the person watched it run.
  moment?: SessionMoment;
}

/*
 * Reads the Feed for a Turn that ended since it was last read. Only a Turn the person watched run plays: the first read
 * of a Session only notes where its Feed ends, and hiding the page forgets what it watched, so a Turn that ended
 * before the page opened, or while the App was away, is not felt ending when it shows again.
 */
export function readEnding(
  seen: SeenEnding | undefined,
  watch: EndingWatch,
  items: readonly FeedViewItem[],
): EndingRead {
  const ending = lastEnding(items);
  const rowId = ending?.row.id ?? null;
  const watching = watch.shown && watch.running;
  const same = seen?.sessionId === watch.sessionId;

  if (!same || rowId === seen.rowId)
    return {
      seen: {
        sessionId: watch.sessionId,
        rowId,
        watched: watch.shown && ((same && seen.watched) || watching),
      },
    };

  const felt = ending && seen.watched && watch.shown;

  return {
    seen: { sessionId: watch.sessionId, rowId, watched: watching },
    moment: felt ? turnEndMoment(ending.end.stopReason) : undefined,
  };
}

/*
 * The Feed's one haptic: how its Turn ended, felt as it ends while the person watches the Session. Streaming text plays
 * none (docs/research/chat-haptics.md).
 */
export function useTurnEndHaptic(
  watch: EndingWatch,
  items: readonly FeedViewItem[] | undefined,
): void {
  const seen = useRef<SeenEnding | undefined>(undefined);
  const { sessionId, shown, running } = watch;

  useEffect(() => {
    if (!items) return;

    const read = readEnding(
      seen.current,
      { sessionId, shown, running },
      items,
    );

    seen.current = read.seen;

    if (read.moment) playSessionHaptic(read.moment);
  }, [sessionId, shown, running, items]);
}
