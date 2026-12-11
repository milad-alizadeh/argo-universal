import type { ConversationStartOutput } from '@repo/contracts';
import type { ConversationConnection } from '../types/conversation-connection';
import { offerTo } from '../utils/offer-to';

interface CallStart {
  // Both operations belong to the Server that received the offer.
  send: (offer: string) => Promise<ConversationStartOutput>;
  end: (conversationId: string) => Promise<void>;
  replaceConversationId?: string;
  followServer?: () => void;
  resumeFeed: () => void;
  refresh?: () => Promise<void>;
  signal?: AbortSignal;
  // The call did not start, and not because the person ended it: the microphone, the offer or the Server's start failed.
  onFailed?: () => void;
}

interface StartedConversation {
  connection: ConversationConnection;
  id: string;
  end: CallStart['end'];
}

// The App owns at most one call, even when the next call starts on a different Server.
export class AppConversation {
  private carried: StartedConversation | undefined;
  private starting: Promise<boolean> = Promise.resolve(false);

  public forgetEnded(id: string): void {
    if (this.carried?.id === id) this.carried = undefined;
  }

  public forgetConnection(connection: ConversationConnection): void {
    if (this.carried?.connection === connection) this.carried = undefined;
  }

  // A later start waits for the previous answer, so it can end even a Conversation still starting on another Server.
  public start(
    connection: ConversationConnection | null,
    call: CallStart,
  ): Promise<boolean> | undefined {
    if (!connection) return undefined;

    this.starting = this.starting
      .then(() => this.place(connection, call))
      .catch(() => false);

    return this.starting;
  }

  private async place(
    connection: ConversationConnection,
    call: CallStart,
  ): Promise<boolean> {
    const { replaceConversationId, signal } = call;

    if (signal?.aborted) return false;

    const { carried } = this;

    if (carried) {
      carried.connection.close();

      // The owning Server already ends this Conversation as part of replacing a lost peer.
      if (carried.id !== replaceConversationId) {
        await carried.end(carried.id);
        this.forgetEnded(carried.id);
      }
    }

    if (signal?.aborted) return false;

    return this.offer(connection, call);
  }

  private async offer(
    connection: ConversationConnection,
    call: CallStart,
  ): Promise<boolean> {
    call.followServer?.();
    let answered = false;

    await offerTo(
      connection,
      async (offer) => {
        await this.connect(connection, call, offer);
        answered = true;
      },
      call.signal,
    );

    if (!answered && !call.signal?.aborted) call.onFailed?.();

    return answered && !call.signal?.aborted;
  }

  private async connect(
    connection: ConversationConnection,
    call: CallStart,
    offer: string,
  ): Promise<void> {
    const { send, end, resumeFeed, refresh, signal } = call;
    let started: ConversationStartOutput | undefined;
    let accepted = false;

    try {
      await send(offer)
        .then((response) => {
          started = response;

          return this.accept(connection, response, call);
        })
        .finally(resumeFeed);
      accepted = true;
      await refresh?.();
    } finally {
      if (!accepted || signal?.aborted)
        await this.release(connection, end, started?.conversationId);
    }
  }

  private async accept(
    connection: ConversationConnection,
    { answer, conversationId }: ConversationStartOutput,
    { end, signal }: CallStart,
  ): Promise<void> {
    this.carried = { connection, id: conversationId, end };
    signal?.throwIfAborted();
    await connection.accept(answer, conversationId);
  }

  private async release(
    connection: ConversationConnection,
    end: CallStart['end'],
    id: string | undefined,
  ): Promise<void> {
    connection.close();

    if (id) {
      await end(id);
      this.forgetEnded(id);
    }
  }
}

export const appConversation = new AppConversation();
