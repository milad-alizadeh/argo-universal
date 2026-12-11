import type { ConversationConnection } from '../types/conversation-connection';

// A refused microphone means no offer, so no call starts and the Composer stays where it was.
export const offerTo = (
  connection: ConversationConnection | null,
  send: (offer: string) => Promise<void> | void,
  signal?: AbortSignal,
): Promise<void> | undefined =>
  connection
    ?.createOffer()
    .then((offer) => {
      if (!signal?.aborted) return send(offer);
    })
    .catch(() => {
      if (!signal?.aborted) connection.close();
    });
