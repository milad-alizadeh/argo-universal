import type { Conversation, ConversationStatus } from '@repo/contracts';
import { appConversation } from '../stores/app-conversation';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';

export type ReopenOutcome = 'started' | 'aborted' | 'failed';

type ReopenResult = ReopenOutcome | boolean | void;

type Reopen = (
  sessionId: string,
  mutes: ConversationMutes,
  replaceConversationId?: string,
) => Promise<ReopenResult> | ReopenResult;

const reopenRetryBaseMs = 500;

const reopenRetryCapMs = 8_000;

const maxReopenFailures = 5;

type ConnectionStatus = {
  online?: boolean;
  active?: boolean;
  failed?: string;
};

type Ended = ConversationStatus['ended'];

type Recovery = {
  call: Conversation;
  mutes: ConversationMutes;
  attemptedDuring: number;
  starting: boolean;
  failures: number;
  retryTimer: ReturnType<typeof setTimeout> | undefined;
};

function canReopen(call: Conversation, ended: Ended): boolean {
  return (
    !ended ||
    (ended.conversationId === call.conversationId &&
      (ended.reason === 'app-disconnected' ||
        ended.reason === 'engine-stopped' ||
        ended.reason === 'provider-closed'))
  );
}

/*
 * If the Server retained the Conversation, the App keeps its peer. After a lost Conversation, its App can place
 * a new one with the Session's briefing. Keep intent across another outage while the replacement offer is in flight.
 */
class ConversationFollower {
  private previous: Conversation | null = null;
  private pending: Recovery | undefined;
  private status: ConversationStatus | undefined;
  private reopen: Reopen | undefined;
  private online = true;
  private active = true;
  private retryEpoch = 0;
  private sawOutage = false;
  // Caps consecutive provider-closed auto-reopens without a connected call in between.
  private providerClosedReopened = false;

  public constructor(private readonly connection: ConversationConnection) {}

  public hear = (
    status: ConversationStatus,
    reopen?: Reopen,
    { online = true, active = true, failed }: ConnectionStatus = {},
  ): void => {
    this.status = status;

    if (status.ended) appConversation.forgetEnded(status.ended.conversationId);
    this.reopen = reopen;
    this.updateTransport(online, active);
    this.connection.setSound(status);
    this.observeCall(status.conversation, status.ended, failed);
  };

  private updateTransport(online: boolean, active: boolean): void {
    if ((this.online && !online) || (!this.active && active)) {
      this.retryEpoch += 1;
      this.providerClosedReopened = false;
    }

    this.online = online;
    this.active = active;
    this.sawOutage ||= !online;
  }

  public recovering = (): boolean => this.pending !== undefined;

  public hangUp(): void {
    this.clearPending();
    this.providerClosedReopened = false;
    this.connection.close();
  }

  private clearPending(): void {
    if (this.pending) clearTimeout(this.pending.retryTimer);
    this.pending = undefined;
  }

  private observeCall(
    call: Conversation | null,
    ended: Ended,
    failed: string | undefined,
  ): void {
    if (!call) {
      this.release(ended);
      this.tryReopen();

      return;
    }

    this.recordActiveCall(call, failed);
    this.tryReopen();
  }

  private recordActiveCall(
    call: Conversation,
    failed: string | undefined,
  ): void {
    if (call.conversationId !== this.previous?.conversationId)
      this.sawOutage = !this.online;

    if (call.status === 'connected') this.providerClosedReopened = false;

    this.previous = call;

    if (this.pending?.call.conversationId !== call.conversationId) {
      this.clearPending();
      this.pending =
        call.conversationId === failed ? this.recoveryFor(call) : undefined;
    }
  }

  private release(ended: Ended): void {
    if (this.previous !== null) {
      if (this.pending) this.pending.attemptedDuring = -1;
      this.pending ??= this.recoverableCall(ended);
      this.previous = null;
      this.connection.close();
    }

    if (this.pending && !canReopen(this.pending.call, ended))
      this.clearPending();
  }

  private recoverableCall(ended: Ended): Recovery | undefined {
    const call = this.previous;

    if (!call || call.conversationId !== this.connection.conversationId())
      return undefined;

    if (!(ended || this.sawOutage) || !canReopen(call, ended)) return undefined;

    if (ended?.reason === 'provider-closed' && !this.sawOutage) {
      if (this.providerClosedReopened) return undefined;
      this.providerClosedReopened = true;
    }

    return this.recoveryFor(call);
  }

  private recoveryFor(call: Conversation): Recovery {
    return {
      call,
      mutes: this.connection.mutes(),
      attemptedDuring: -1,
      starting: false,
      failures: 0,
      retryTimer: undefined,
    };
  }

  private tryReopen(): void {
    const { pending, reopen, status } = this;

    // The stopping Engine may announce the end before closing its socket. Wait for the replacement Engine.
    if (
      !pending ||
      !reopen ||
      !this.online ||
      !status?.enabled ||
      (!status.conversation && status.ended?.reason === 'engine-stopped') ||
      pending.starting ||
      pending.retryTimer !== undefined ||
      pending.attemptedDuring === this.retryEpoch
    )
      return;

    const replaceConversationId = status.conversation?.conversationId;
    pending.attemptedDuring = this.retryEpoch;
    pending.starting = true;

    void Promise.resolve(
      reopen(pending.call.sessionId, pending.mutes, replaceConversationId),
    ).then((outcome) => this.finishReopen(pending, outcome));
  }

  private finishReopen(pending: Recovery, outcome: ReopenResult): void {
    pending.starting = false;

    if (this.pending !== pending) return;

    if (outcome === false || outcome === 'aborted') {
      this.clearPending();

      return;
    }

    if (outcome === 'failed') {
      this.scheduleRetry(pending);

      return;
    }

    this.tryReopen();
  }

  // Transient reopen failure (e.g. replacement Engine still booting after SIGTERM): retry with bounded backoff.
  private scheduleRetry(pending: Recovery): void {
    if (pending.failures >= maxReopenFailures) {
      this.clearPending();

      return;
    }

    const delay = Math.min(
      reopenRetryBaseMs * 2 ** pending.failures,
      reopenRetryCapMs,
    );

    pending.failures += 1;

    pending.retryTimer = setTimeout(() => {
      if (this.pending !== pending) return;

      pending.retryTimer = undefined;
      pending.attemptedDuring = -1;
      this.tryReopen();
    }, delay);
  }
}

export const followConversation = (
  connection: ConversationConnection,
): ConversationFollower => new ConversationFollower(connection);
