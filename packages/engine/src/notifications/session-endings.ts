import type { Subscription } from 'xstate';
import type { CommittedTurnEnding } from '../feed';
import {
  isSessionWorking,
  type OpenSessionsActorRef,
  type SessionActorRef,
} from '../sessions';

type Snapshot = ReturnType<SessionActorRef['getSnapshot']>;

/*
 * A Turn's ending notifies only once its Session is idle: while a queued Prompt, a Turn the Agent
 * started itself, or background work keeps the Agent working, the ending waits. A newer Turn of the
 * same Session replaces it, since that Turn's own ending will notify.
 */
export class SessionEndings {
  private readonly waiting = new Map<string, Subscription>();
  public constructor(
    private readonly sessions: OpenSessionsActorRef,
    private readonly publish: (ending: CommittedTurnEnding) => void,
  ) {}

  public ended(ending: CommittedTurnEnding): void {
    this.forget(ending.sessionId);
    const actor = this.actor(ending.sessionId);

    if (!actor) return this.publish(ending);

    const snapshot = actor.getSnapshot();

    if (superseded(snapshot, ending)) return;

    if (!isSessionWorking(snapshot)) return this.publish(ending);
    this.wait(actor, ending);
  }

  public working(sessionId: string): boolean {
    const actor = this.actor(sessionId);

    return actor !== undefined && isSessionWorking(actor.getSnapshot());
  }

  public stop(): void {
    for (const sessionId of this.waiting.keys()) this.forget(sessionId);
  }

  private wait(actor: SessionActorRef, ending: CommittedTurnEnding): void {
    const subscription = actor.subscribe({
      next: (snapshot): void => {
        if (superseded(snapshot, ending)) this.forget(ending.sessionId);
        else if (!isSessionWorking(snapshot)) this.release(ending);
      },
      complete: (): void => this.release(ending),
      error: (): void => this.release(ending),
    });

    this.waiting.set(ending.sessionId, subscription);
  }

  private release(ending: CommittedTurnEnding): void {
    if (!this.waiting.has(ending.sessionId)) return;
    this.forget(ending.sessionId);
    this.publish(ending);
  }

  private forget(sessionId: string): void {
    this.waiting.get(sessionId)?.unsubscribe();
    this.waiting.delete(sessionId);
  }

  private actor(sessionId: string): SessionActorRef | undefined {
    return this.sessions.getSnapshot().context.sessions[sessionId];
  }
}

const superseded = (snapshot: Snapshot, ending: CommittedTurnEnding): boolean =>
  snapshot.context.activeTurnId !== null &&
  snapshot.context.activeTurnId !== ending.turnId;
