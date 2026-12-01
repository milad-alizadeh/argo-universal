import type { LegendListRef } from '@legendapp/list/react-native';
import { useNewestKeyWhenLeftEnd } from '@repo/kit/primitives/lists/list';
import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import type { FeedEntry } from './feed-entry';
import { type FeedOpening, feedOpening } from './feed-opening';

interface PositionInput {
  entries: FeedEntry[];
  newestKey: string;
  opensAtStart?: boolean;
  sessionId?: string;
}

// Tells `onAtEndChange` whether the end is shown, as the Feed mounts and whenever that changes.
export function useReportsAtEnd(
  atEnd: boolean,
  onAtEndChange: ((atEnd: boolean) => void) | undefined,
): void {
  const report = useEffectEvent(() => onAtEndChange?.(atEnd));
  useEffect(() => report(), [atEnd]);
}

export interface FeedScrollPosition {
  opening: FeedOpening;
  newestKeyWhenLeftEnd: string | null;
  atEnd: boolean;
}

// Where the reader is in the Feed: where it opened, and whether they left the end.
export function useFeedScrollPosition(
  list: RefObject<LegendListRef | null>,
  input: PositionInput,
): FeedScrollPosition {
  const [opening] = useState(() => feedOpening(input));

  const newestKeyWhenLeftEnd = useNewestKeyWhenLeftEnd(list, input.newestKey, {
    // Where the list's end is on screen, whatever the list is following.
    atEnd: 'isNearEnd',
    opensAway: opening.initialScrollIndex !== undefined,
  });

  return {
    opening,
    newestKeyWhenLeftEnd,
    atEnd: newestKeyWhenLeftEnd === null,
  };
}
