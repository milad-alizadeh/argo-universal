import type { SessionActorRef } from './session-machine';

/*
 * Whether a Session's Agent is still working: a Turn runs, a queued Prompt is being dispatched, or
 * the Agent reports background work that is it working or will start it again. Only a Session that
 * is not working may be Unread or notify that it is done.
 */
export const isSessionWorking = (
  snapshot: ReturnType<SessionActorRef['getSnapshot']>,
): boolean =>
  snapshot.hasTag('running') ||
  snapshot.context.activeTurnId !== null ||
  snapshot.context.backgroundWork.length > 0;
