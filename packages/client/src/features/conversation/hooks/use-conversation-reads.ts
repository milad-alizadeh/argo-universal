import type {
  ConversationStartInput,
  ConversationStartOutput,
} from '@repo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTRPC, useTRPCClient } from '#features/connection';
import { appConversation } from '../stores/app-conversation';
import {
  placedConversation,
  type ConversationPlacement,
} from '../stores/placed-conversation';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';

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
  end: (sessionId: string, conversationId: string) => Promise<void>;
  // Reads the Server's status again, so it carries the call before the placed one gives way.
  refresh: () => Promise<void>;
  resumeFeed: () => void;
}

// The placed call gives way once the status has been read again: to the Server's call, or to nothing if it failed.
async function placeCall(
  placement: ConversationPlacement,
  connection: ConversationConnection | null,
  placing: Placing,
): Promise<boolean> {
  const { mutes } = placing;

  await appConversation.start(connection, {
    end: (id) => placing.end(placement.sessionId, id),
    ...(placing.replaceConversationId && {
      replaceConversationId: placing.replaceConversationId,
    }),
    send: (offer) => {
      if (mutes) {
        connection?.setMicrophoneMuted(mutes.microphone);
        connection?.setSpeakerMuted(mutes.speaker);
      }

      return placing.start({
        sessionId: placement.sessionId,
        offer,
        ...(placing.replaceConversationId && {
          replaceConversationId: placing.replaceConversationId,
        }),
      });
    },
    resumeFeed: placing.resumeFeed,
    refresh: placing.refresh,
    signal: placement.signal,
  });
  placedConversation.finish(placement);

  return !placement.signal.aborted;
}

const endTimeoutMs = 10_000;

function usePlacing(resumeFeed: () => void): Placing {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const client = useTRPCClient();
  const queryKey = trpc.conversation.status.queryKey();

  return {
    start: (input) => client.conversation.start.mutate(input),
    end: async (sessionId, conversationId) => {
      const request = new AbortController();
      const limit = setTimeout(() => request.abort(), endTimeoutMs);

      try {
        await client.conversation.end.mutate(
          { sessionId, conversationId },
          { signal: request.signal },
        );
      } finally {
        clearTimeout(limit);
      }
    },
    refresh: () => cache.invalidateQueries({ queryKey }),
    resumeFeed,
  };
}

/*
 * Starting a call in a Session: the call is placed at once, so its status, glow and End show on the frame the person
 * pressed, and the microphone, the offer and the Server's start follow; then the page's Feed resumes.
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
