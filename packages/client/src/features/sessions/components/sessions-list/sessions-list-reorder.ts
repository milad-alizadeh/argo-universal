import { useLayoutEffect, useState } from 'react';
import type { SessionsListEntry } from '../sessions-list-entries';

// How long newly mounted rows may fade after the order changes.
const reorderMilliseconds = 250;

// Keeps the keyed rows’ entrance fade available while the list adds or removes rows.
export function useFadeRowsOnReorder(entries: SessionsListEntry[]): boolean {
  const entryOrder = entries.map((entry) => entry.id).join('|');
  const [seenOrder, setSeenOrder] = useState(entryOrder);
  const [changed, setChanged] = useState(false);

  if (seenOrder !== entryOrder) {
    setSeenOrder(entryOrder);

    // The list filling after an empty first render is the load, not a reorder.
    if (seenOrder !== '') setChanged(true);
  }

  useLayoutEffect(() => {
    if (!changed) return;

    const settle = setTimeout(() => setChanged(false), reorderMilliseconds);

    return (): void => clearTimeout(settle);
  }, [changed, entryOrder]);

  return changed;
}
