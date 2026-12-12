import type { StopReason } from '@repo/contracts';
import type { Haptic } from './haptic-player';
import { playHaptic } from './play-haptic';

/*
 * The moments of a Session a phone answers with a haptic (docs/research/chat-haptics.md). Send and Stop are presses, so
 * impacts; a Turn's ending is an outcome, so a notification. Streaming text plays none: a Turn runs for minutes, and a
 * long-running haptic dilutes what each one means.
 */
export type SessionMoment = 'send' | 'stop' | 'done' | 'cut-short' | 'failed';

export const sessionHaptics: Record<SessionMoment, Haptic> = {
  send: { ios: { impact: 'light' }, android: 'confirm' },
  stop: { ios: { impact: 'medium' }, android: 'confirm' },
  done: { ios: { notification: 'success' }, android: 'confirm' },
  'cut-short': { ios: { notification: 'warning' }, android: 'reject' },
  failed: { ios: { notification: 'error' }, android: 'reject' },
};

/*
 * How a Turn's ending feels. A cancelled Turn plays nothing: the person pressed Stop and felt it then, or stopped it on
 * another Device. Sign-in trouble fails the Turn like an error.
 */
const turnEndMoments: Record<StopReason, SessionMoment | undefined> = {
  end_turn: 'done',
  max_tokens: 'cut-short',
  max_turn_requests: 'cut-short',
  refusal: 'cut-short',
  error: 'failed',
  auth_required: 'failed',
  cancelled: undefined,
};

export const turnEndMoment = (reason: StopReason): SessionMoment | undefined =>
  turnEndMoments[reason];

export const playSessionHaptic = (moment: SessionMoment): void =>
  playHaptic(sessionHaptics[moment]);
