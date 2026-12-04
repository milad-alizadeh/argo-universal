import type {
  ConversationStartInput,
  ConversationStartOutput,
} from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import {
  placedConversation,
  type ConversationPlacement,
} from '../stores/placed-conversation';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';
import { startConversation } from '../utils/start-conversation';

// A Session's title as the Sessions list reads it; none until it loads, or without a Session.
export function useSessionTitle(
  sessionId: string | undefined,
): string | undefined {
  const trpc = useTRPC();
  const input = { sessionId, archived: false };

  const listed = useQuery({
    ...trpc.session.list.queryOptions(input),
    enabled: sessionId !== undefined,
  });

  return listed.data?.sessions[0]?.title;
}

const nothingToResume = (): void => {};

type Start = (
  input: ConversationStartInput,
) => Promise<ConversationStartOutput>;

interface Placing {
  mutes?: ConversationMutes;
  replaceConversationId?: string;
  start: Start;
  end: (sessionId: string, conversationId: string) => void;
  // Reads the Server's status again, so it carries the call before the placed one gives way.
  refresh: () => Promise<void>;
  resumeFeed: () => void;
}

const unwanted = (): Error =>
  new Error('The Conversation was ended before it began');

/*
 * Sends the offer while the call is still wanted. A call ended before the offer is never sent; one ended before the
 * answer came is ended on the Server too, and either way the connection lets go of the microphone.
 */
function sendWhileWanted(
  { sessionId, signal }: ConversationPlacement,
  {
    start,
    end,
    replaceConversationId,
  }: Pick<Placing, 'start' | 'end' | 'replaceConversationId'>,
): (offer: string) => Promise<ConversationStartOutput> {
  return async (offer) => {
    signal.throwIfAborted();

    const started = await start({
      sessionId,
      offer,
      ...(replaceConversationId && { replaceConversationId }),
    });

    if (!signal.aborted) return started;
    end(sessionId, started.conversationId);
    throw unwanted();
  };
}

// The placed call gives way once the status has been read again: to the Server's call, or to nothing if it failed.
async function placeCall(
  placement: ConversationPlacement,
  connection: ConversationConnection | null,
  placing: Placing,
): Promise<boolean> {
  const { mutes } = placing;
  const send = sendWhileWanted(placement, placing);
  let startedConversationId: string | undefined;

  await startConversation(connection, {
    send: async (offer) => {
      if (mutes) {
        connection?.setMicrophoneMuted(mutes.microphone);
        connection?.setSpeakerMuted(mutes.speaker);
      }

      const started = await send(offer);
      startedConversationId = started.conversationId;

      return started;
    },
    resumeFeed: placing.resumeFeed,
    signal: placement.signal,
  });
  await placing.refresh();
  placedConversation.finish(placement);

  if (placement.signal.aborted && startedConversationId)
    placing.end(placement.sessionId, startedConversationId);

  return !placement.signal.aborted;
}

function usePlacing(resumeFeed: () => void): Placing {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const start = useMutation(trpc.conversation.start.mutationOptions());
  const end = useMutation(trpc.conversation.end.mutationOptions());
  const queryKey = trpc.conversation.status.queryKey();

  return {
    start: start.mutateAsync,
    end: (sessionId, conversationId) =>
      end.mutate({ sessionId, conversationId }),
    refresh: () => cache.invalidateQueries({ queryKey }),
    resumeFeed,
  };
}

/*
 * Starting a call in a Session: the call is placed at once, so its status, glow and End show on the frame the person
 * pressed, and the microphone, the offer and the Server's start follow; then the page's Feed resumes (see `startConversation`).
 */
export function useStartCall(
  connection: ConversationConnection | null,
  resumeFeed: () => void = nothingToResume,
): (
  sessionId: string,
  mutes?: ConversationMutes,
  replaceConversationId?: string,
) => Promise<boolean> {
  const placing = usePlacing(resumeFeed);

  return (sessionId, mutes, replaceConversationId) => {
    const placement = placedConversation.place(sessionId);

    return placeCall(placement, connection, {
      ...placing,
      ...(mutes && { mutes }),
      ...(replaceConversationId && { replaceConversationId }),
    });
  };
}
