import {
  agentReportsCommand,
  reachedAutoCompact,
  type AutoCompactSetting,
} from '@repo/contracts';
import type { Subscription } from 'xstate';
import type { OpenSessions } from './open-sessions';
import type { SessionContext } from './session-context';
import type { SessionActorRef } from './session-machine';
import type { TurnHappening } from './turn-happenings';

type TurnEnded = Extract<TurnHappening, { type: 'turn.ended' }>;

type SessionView = Pick<
  SessionContext,
  'usage' | 'slashCommands' | 'promptQueue'
>;

export const compactCommand = '/compact';

// Whether the Session's last Prompt was the Agent's /compact, sent by the person or by Auto-compact.
export const promptedCompact = ({
  acpPrompt,
}: Pick<SessionContext, 'acpPrompt'>): boolean => {
  const [first] = acpPrompt?.prompt ?? [];

  return first?.type === 'text' && first.text.trim() === compactCommand;
};

/*
 * Whether a Session compacts now its Turn has ended (ADR-0081): it reached the count, the Agent offers /compact,
 * nothing waits in its queue, and it has not compacted since it last read below the count.
 */
export function shouldAutoCompact({
  setting,
  session,
  ended,
  compactedAbove,
}: {
  setting: AutoCompactSetting;
  session: SessionView;
  ended: Pick<TurnEnded, 'stopReason'>;
  compactedAbove: boolean;
}): boolean {
  return (
    ended.stopReason === 'end_turn' &&
    !compactedAbove &&
    session.promptQueue.items.length === 0 &&
    agentReportsCommand(session.slashCommands, 'compact') &&
    reachedAutoCompact(setting, session.usage?.used)
  );
}

export type AutoCompactSources = {
  open: Pick<OpenSessions, 'ids' | 'session' | 'subscribe'>;
  setting: () => AutoCompactSetting;
  // Queues the Agent's /compact on the Session, the Compact button's route, so a Prompt sent meanwhile waits behind it.
  compact: (sessionId: string) => Promise<void>;
};

/*
 * Compacts each open Session whose context reached the Auto-compact count when a Turn ends. An Agent with its own
 * setting usually compacts first, inside the Turn; this catches every other Agent. A Session that compacted and still
 * reads above the count is left alone until it reads below it, so a count under the Agent's floor never loops.
 */
export class AutoCompactWatch {
  private readonly following = new Map<
    string,
    { actor: SessionActorRef; subscription: Subscription }
  >();
  // Sessions compacted since they last read below the count.
  private readonly compactedAbove = new Set<string>();
  private opened: Subscription | undefined;

  public constructor(
    private readonly sources: AutoCompactSources,
    private readonly log: (message: string) => void,
  ) {}

  public start(stopping: AbortSignal): void {
    if (stopping.aborted) return;

    this.opened = this.sources.open.subscribe({ next: () => this.refresh() });
    stopping.addEventListener('abort', () => this.stop(), { once: true });
    this.refresh();
  }

  private stop(): void {
    this.opened?.unsubscribe();

    for (const { subscription } of this.following.values())
      subscription.unsubscribe();
    this.following.clear();
    this.compactedAbove.clear();
  }

  private refresh(): void {
    const ids = new Set(this.sources.open.ids());

    for (const [id, followed] of this.following) {
      if (ids.has(id) && this.sources.open.session(id) === followed.actor)
        continue;
      followed.subscription.unsubscribe();
      this.following.delete(id);
      this.compactedAbove.delete(id);
    }

    for (const id of ids) this.follow(id);
  }

  private follow(id: string): void {
    if (this.following.has(id)) return;

    const actor = this.sources.open.session(id);

    if (!actor) return;

    const subscription = actor.on('turn.ended', (ended) =>
      this.turnEnded(id, actor, ended),
    );

    this.following.set(id, { actor, subscription });
  }

  private turnEnded(
    id: string,
    actor: SessionActorRef,
    ended: TurnEnded,
  ): void {
    const setting = this.sources.setting();
    const session = actor.getSnapshot().context;

    // A compaction the person ran counts as one Auto-compact would have run.
    if (promptedCompact(session)) this.compactedAbove.add(id);

    if (!reachedAutoCompact(setting, session.usage?.used))
      this.compactedAbove.delete(id);

    const compactedAbove = this.compactedAbove.has(id);

    if (!shouldAutoCompact({ setting, session, ended, compactedAbove })) return;

    this.compactedAbove.add(id);
    // The Session settles its Turn's end first. A send that fails leaves the next Turn's end to try again.
    queueMicrotask(() => {
      this.sources.compact(id).catch((error: Error) => {
        this.compactedAbove.delete(id);
        this.log(`Could not auto-compact Session ${id}: ${String(error)}`);
      });
    });
  }
}
