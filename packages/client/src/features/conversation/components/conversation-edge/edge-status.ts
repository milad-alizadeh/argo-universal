import type { Conversation } from '@repo/contracts';

// What the Composer edge needs of the call: its state, its trouble and whether the person's microphone is muted.
export type EdgeCall = Pick<Conversation, 'state' | 'trouble'> & {
  microphoneMuted: boolean;
};

export interface EdgeLook {
  label: string;
  tone: 'neutral' | 'muted' | 'danger';
  // Whether the call's timer shows beside the label: not until the call connects.
  timer: boolean;
}

const stateLooks: Record<Conversation['state'], EdgeLook> = {
  none: { label: 'Connecting…', tone: 'muted', timer: false },
  listening: { label: 'Listening', tone: 'neutral', timer: true },
  talking: { label: 'Talking', tone: 'neutral', timer: true },
  thinking: { label: 'Thinking', tone: 'neutral', timer: true },
};

const troubleLooks: Record<NonNullable<Conversation['trouble']>, EdgeLook> = {
  reconnecting: { label: 'Reconnecting…', tone: 'neutral', timer: true },
  'microphone-blocked': { label: 'Mic blocked', tone: 'danger', timer: true },
};

const mutedLook: EdgeLook = { label: 'Mic off', tone: 'danger', timer: true };

// Trouble first, then a muted microphone, then what the call is doing.
export function edgeLookOf(call: EdgeCall): EdgeLook {
  if (call.trouble) return troubleLooks[call.trouble];

  return call.microphoneMuted ? mutedLook : stateLooks[call.state];
}
