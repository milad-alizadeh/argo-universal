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

// Where an item sits in the Feed: its newest row's position. Rows a Server keeps elsewhere, such as Started Sessions, have none here.
function positionOf(item: FeedViewItem): number | undefined {
  if (item.type === 'group') return newestPosition(item.items);

  if (item.type === 'exploration') return item.toolCalls.at(-1)?.position;

  if ('row' in item) return item.row.position;

  return 'position' in item ? item.position : undefined;
}

// The newest position the Feed holds, or -1 for an empty Feed.
const newestPosition = (items: readonly FeedViewItem[]): number =>
  items.reduce((newest, item) => Math.max(newest, positionOf(item) ?? -1), -1);

// How far one Session's Feed reached at the last read, and whether the person has watched a Turn run since.
export interface SeenEnding {
  sessionId: string;
  newest: number;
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

const isNewEnding = (
  ending: TurnEnding | undefined,
  seen: SeenEnding,
): ending is TurnEnding =>
  ending !== undefined && ending.row.position > seen.newest;

/*
 * Reads the Feed for a Turn that ended since it was last read: an ending past everything the Feed held then, so an
 * older page never counts. Only a Turn the person watched run plays: the first read of a Session only notes how far
 * its Feed reaches, and hiding the page forgets what it watched, so a Turn that ended before the page opened, or while
 * the App was away, is not felt ending when it shows again.
 */
export function readEnding(
  seen: SeenEnding | undefined,
  watch: EndingWatch,
  items: readonly FeedViewItem[],
): EndingRead {
  const ending = lastEnding(items);
  const watching = watch.shown && watch.running;
  const next = {
    sessionId: watch.sessionId,
    newest: Math.max(newestPosition(items), seen?.newest ?? -1),
  };

  if (seen?.sessionId !== watch.sessionId)
    return {
      seen: { ...next, newest: newestPosition(items), watched: watching },
    };

  if (!isNewEnding(ending, seen))
    return {
      seen: { ...next, watched: watch.shown && (seen.watched || watching) },
    };

  const felt = seen.watched && watch.shown;

  return {
    seen: { ...next, watched: watching },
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
  // Taken apart so the effect runs on what changed, not on each new object.
  const { sessionId, shown, running } = watch;

  useEffect(() => {
    if (!items) return;

    const read = readEnding(seen.current, { sessionId, shown, running }, items);

    seen.current = read.seen;

    if (read.moment) playSessionHaptic(read.moment);
  }, [sessionId, shown, running, items]);
}
