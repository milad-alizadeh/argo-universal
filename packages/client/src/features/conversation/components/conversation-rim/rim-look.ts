import type { RimLightProps } from '@repo/kit/primitives/status/rim-light';
import type { BandState } from '../conversation-band/band-motion';

// How the light round the Composer's edge shows a call, and whose voice it follows.
export type RimLook = Pick<RimLightProps, 'tone' | 'travels' | 'direction'> & {
  voice?: 'user' | 'agent';
};

// Nobody is speaking: the rim rests as a hairline.
const rest: RimLook = {};

/*
 * The person's voice is warm and goes clockwise; the Agent's is cool and goes the other way, so the two differ by more
 * than colour. Trouble holds the whole rim in its own colour, with the state written beside the timer.
 */
const looks: Record<BandState, RimLook> = {
  listening: {
    tone: 'speech',
    travels: true,
    direction: 'clockwise',
    voice: 'user',
  },
  talking: {
    tone: 'info',
    travels: true,
    direction: 'counterclockwise',
    voice: 'agent',
  },
  thinking: rest,
  connecting: rest,
  muted: rest,
  reconnecting: { tone: 'warning', travels: false },
  blocked: { tone: 'danger', travels: false },
};

export const rimLookOf = (state: BandState): RimLook => looks[state];

// A light that holds still says nothing by moving, so its state is written out.
export const holdsStill = (state: BandState): boolean =>
  looks[state].travels === false;
