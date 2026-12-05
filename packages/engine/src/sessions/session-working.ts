import type { SessionActorRef } from './session-machine';

export type SessionActorSnapshot = ReturnType<SessionActorRef['getSnapshot']>;

/*
 * Whether a Session's Agent is still working: a Turn runs, a queued Prompt is being dispatched, or
 * the Agent reports background work that is it working or will start it again. Only a Session that
 * is not working may be Unread or notify that it is done.
 */
export const isSessionWorking = (snapshot: SessionActorSnapshot): boolean =>
  snapshot.hasTag('running') ||
  snapshot.context.activeTurnId !== null ||
  snapshot.context.backgroundWorking;
