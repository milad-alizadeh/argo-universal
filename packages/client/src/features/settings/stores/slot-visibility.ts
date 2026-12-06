import { useMemo } from 'react';
import { type SlotChoices, useSlotChoices } from './slot-choices';

// What a Slot shows on this Device: the Plugins left on.
export interface SlotVisibility {
  shows: (pluginId: string) => boolean;
}

export function slotVisibility({ hidden }: SlotChoices): SlotVisibility {
  return { shows: (pluginId) => !hidden.includes(pluginId) };
}

export function useSlotVisibility(slotId: string): SlotVisibility {
  const choices = useSlotChoices(slotId);

  return useMemo(() => slotVisibility(choices), [choices]);
}
