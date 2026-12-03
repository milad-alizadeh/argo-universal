import type { Conversation } from '@repo/contracts';
import type { BandState } from './band-motion';

// What the band needs of the call: its state, its trouble and whether the person's microphone is muted.
export type BandCall = Pick<Conversation, 'state' | 'trouble'> & {
  microphoneMuted: boolean;
};

const bandStates = {
  none: 'connecting',
  listening: 'listening',
  talking: 'talking',
  thinking: 'thinking',
} as const satisfies Record<Conversation['state'], BandState>;

const troubleStates = {
  reconnecting: 'reconnecting',
  'microphone-blocked': 'blocked',
} as const satisfies Record<NonNullable<Conversation['trouble']>, BandState>;

// Trouble first, then a muted microphone, then what the call is doing.
export function bandStateOf(call: BandCall): BandState {
  if (call.trouble) return troubleStates[call.trouble];

  return call.microphoneMuted ? 'muted' : bandStates[call.state];
}
