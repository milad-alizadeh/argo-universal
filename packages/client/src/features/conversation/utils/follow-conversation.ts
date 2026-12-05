import type { Conversation, ConversationStatus } from '@repo/contracts';
import { appConversation } from '../stores/app-conversation';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';

type Reopen = (
  sessionId: string,
  mutes: ConversationMutes,
  replaceConversationId?: string,
) => Promise<boolean> | void;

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
};

function canReopen(
  call: Conversation,
  ended: Ended,
  interrupted: boolean,
): boolean {
  return (
    !ended ||
    (ended.conversationId === call.conversationId &&
      (ended.reason === 'app-disconnected' ||
        ended.reason === 'engine-stopped' ||
        (ended.reason === 'provider-closed' && interrupted)))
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

  public constructor(private readonly connection: ConversationConnection) {}

  public hear = (
    status: ConversationStatus,
    reopen?: Reopen,
    { online = true, active = true, failed }: ConnectionStatus = {},
  ): void => {
    this.status = status;

    if (status.ended) appConversation.forgetEnded(status.ended.conversationId);
    this.reopen = reopen;

    if ((this.online && !online) || (!this.active && active))
      this.retryEpoch += 1;

    this.online = online;
    this.active = active;
    this.sawOutage ||= !online;
    this.connection.setSound(status);
    this.observeCall(status.conversation, status.ended, failed);
  };

  public recovering = (): boolean => this.pending !== undefined;

  public hangUp(): void {
    this.pending = undefined;
    this.connection.close();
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

    if (call !== this.previous) this.sawOutage = !this.online;

    this.previous = call;

    if (this.pending?.call.conversationId !== call.conversationId)
      this.pending =
        call.conversationId === failed ? this.recoveryFor(call) : undefined;

    this.tryReopen();
  }

  private release(ended: Ended): void {
    if (this.previous !== null) {
      if (this.pending) this.pending.attemptedDuring = -1;
      this.pending ??= this.recoverableCall(ended);
      this.previous = null;
      this.connection.close();
    }

    if (this.pending && !canReopen(this.pending.call, ended, this.sawOutage))
      this.pending = undefined;
  }

  private recoverableCall(ended: Ended): Recovery | undefined {
    const call = this.previous;

    if (!call || call.conversationId !== this.connection.conversationId())
      return undefined;

    if (!(ended || this.sawOutage) || !canReopen(call, ended, this.sawOutage))
      return undefined;

    return this.recoveryFor(call);
  }

  private recoveryFor(call: Conversation): Recovery {
    return {
      call,
      mutes: this.connection.mutes(),
      attemptedDuring: -1,
      starting: false,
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
      pending.attemptedDuring === this.retryEpoch
    )
      return;

    const replaceConversationId = status.conversation?.conversationId;
    pending.attemptedDuring = this.retryEpoch;
    pending.starting = true;

    void Promise.resolve(
      reopen(pending.call.sessionId, pending.mutes, replaceConversationId),
    ).then((wanted) => {
      pending.starting = false;

      if (this.pending === pending && wanted === false)
        this.pending = undefined;

      this.tryReopen();
    });
  }
}

export const followConversation = (
  connection: ConversationConnection,
): ConversationFollower => new ConversationFollower(connection);
