import type { Tone } from '@repo/kit/primitives/content/text';
import type { AppServerState } from './app-server';

const stateLabels = {
  connected: 'Connected',
  connecting: 'Connecting…',
  unreachable: 'Not found on this network',
  'not-allowed': 'Needs pairing again',
} as const satisfies Record<AppServerState, string>;

// Each Server says its own state in words, so one unreachable computer says nothing about the next.
export const serverStateLabel = (state: AppServerState): string =>
  stateLabels[state];

// Grey is a computer that did not answer, and red one that answered and no longer knows this Device.
const stateTones = {
  connected: 'success',
  connecting: 'muted',
  unreachable: 'muted',
  'not-allowed': 'danger',
} as const satisfies Record<AppServerState, Tone>;

export const serverStateTone = (state: AppServerState): Tone =>
  stateTones[state];
