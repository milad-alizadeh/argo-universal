import type { ConversationStartOutput } from '@repo/contracts';
import type { ConversationConnection } from '../types/conversation-connection';
import { offerTo } from './offer-to';

interface CallStart {
  // Asks the Server to start the call with the offer; resolves with the Conversation provider's answer.
  send: (offer: string) => Promise<ConversationStartOutput>;
  // Opens the page's live Feed again when the Server had closed it.
  resumeFeed: () => void;
  signal?: AbortSignal;
}

/*
 * Starting a call: the offer goes to the Server, and its answer completes the connection. The Server opens a closed
 * Session to start the call, and the call then writes and starts Turns the page never asked for, so the page's Feed is
 * resumed after the start as after any command, whether it started or failed with a Notice.
 */
export const startConversation = (
  connection: ConversationConnection | null,
  { send, resumeFeed, signal }: CallStart,
): Promise<void> | undefined =>
  offerTo(
    connection,
    (offer) =>
      send(offer)
        .then(async ({ answer, conversationId }): Promise<void> => {
          if (!signal?.aborted)
            await connection?.accept(answer, conversationId);
        })
        .finally(resumeFeed),
    signal,
  );
