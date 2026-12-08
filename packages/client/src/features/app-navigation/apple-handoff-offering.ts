import type { AppleHandoffPlace } from '@repo/contracts';
import { appleHandoffPlace, type ShownPlace } from './apple-handoff-place';

export interface AppleHandoffOffering {
  // Told each time the shown route, the Looked-at Server or what is known of the Servers changes.
  show: (shown: Omit<ShownPlace, 'previous'>) => void;
  // The App holds no Server any more, so nothing it showed can be opened.
  withdraw: () => void;
}

const samePlace = (
  one: AppleHandoffPlace | undefined,
  other: AppleHandoffPlace | undefined,
): boolean => one?.serverId === other?.serverId && one?.path === other?.path;

// Remembers what this Device offers, so it is told only of a change; `null` offers nothing.
export function appleHandoffOffering(
  offer: (place: AppleHandoffPlace | null) => void,
): AppleHandoffOffering {
  let offered: AppleHandoffPlace | undefined;
  let lookedAt: string | undefined;

  const change = (place?: AppleHandoffPlace): void => {
    if (samePlace(place, offered)) return;

    offered = place;
    offer(place ?? null);
  };

  return {
    show: (shown) => {
      // A pushed Screen keeps offering what is under it only while the same Server is looked at.
      const previous = shown.serverHandle === lookedAt ? offered : undefined;
      lookedAt = shown.serverHandle;
      change(appleHandoffPlace({ ...shown, previous }));
    },
    withdraw: () => change(),
  };
}
