import type { UndertoneLight } from '@repo/kit/primitives/status/undertone';
import type { BandState } from '../conversation-band/band-motion';
import { bandLookOf, type EdgeCall } from '../conversation-band/band-state';

// Whose level a light follows: the person's microphone, or the Agent's voice.
export type LitVoice = 'user' | 'agent';

export interface UndertoneLook {
  // The light under the Composer; none while the call connects, or is in trouble.
  light?: UndertoneLight;
  // The call's state in words, for a screen reader; none while no light shows.
  label?: string;
  // The voice whose level the light swells and dips with; none for a light that breathes or stays a trace.
  voice?: LitVoice;
}

const rest: UndertoneLook = {};

// The person's light sits under the microphone's end of the Composer, the Agent's under the other.
const person: UndertoneLight = { tone: 'speech', place: 'end' };

const looks: Record<BandState, UndertoneLook> = {
  connecting: rest,
  listening: { light: person, voice: 'user' },
  talking: { light: { tone: 'info', place: 'start' }, voice: 'agent' },
  thinking: { light: { tone: 'info', place: 'centre', breathes: true } },
  // A muted microphone is heard as silence: the trace stays, so the call still reads as open.
  muted: { light: person },
  // No light is designed for a call in trouble yet (#2796): the band stays for it, and the light rests.
  reconnecting: rest,
  blocked: rest,
};

// What the light under the Composer shows for a call.
export function undertoneLookOf(call: EdgeCall): UndertoneLook {
  const band = bandLookOf(call);
  const look = looks[band.state];

  return look.light ? { ...look, label: band.label } : look;
}

// A call in trouble has no light yet, so it keeps the band along the Composer's edge, which says what is wrong.
export const inTrouble = (call: EdgeCall): boolean => Boolean(call.trouble);
