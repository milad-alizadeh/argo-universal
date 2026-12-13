import type {
  ConversationStartInput,
  ConversationStartOutput,
  ConversationStatus,
  ConversationUpdate,
} from '@repo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useContext } from 'react';
import { useTRPC, useTRPCClient } from '#features/connection';
import { useServerScope } from '#lib/product/server-scope';
import { appConversation } from '../stores/app-conversation';
import { PinConversationServerContext } from '../stores/conversation-connection-context';
import { playConversationHaptic } from '../stores/conversation-haptics';
import {
  placedConversation,
  type ConversationPlacement,
} from '../stores/placed-conversation';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';
import { armPcmIfNeeded } from '../utils/arm-pcm';
import type { ReopenOutcome } from '../utils/follow-conversation';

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
  followServer: () => void;
}

// The placed call gives way once the status has been read again: to the Server's call, or to nothing if it failed.
async function placeCall(
  placement: ConversationPlacement,
  connection: ConversationConnection | null,
  placing: Placing,
): Promise<ReopenOutcome> {
  const { mutes } = placing;

  const started =
    (await appConversation.start(connection, {
      end: (id) => placing.end(placement.sessionId, id),
      ...(placing.replaceConversationId && {
        replaceConversationId: placing.replaceConversationId,
      }),
      send: (offer) => {
        if (mutes) {
          connection?.setMicrophoneMuted(mutes.microphone);
          connection?.setSpeakerMuted(mutes.speaker);
        }

        const sampleRate = connection?.sampleRate?.();

        return placing.start({
          sessionId: placement.sessionId,
          offer,
          ...(sampleRate !== undefined && { sampleRate }),
          ...(placing.replaceConversationId && {
            replaceConversationId: placing.replaceConversationId,
          }),
        });
      },
      resumeFeed: placing.resumeFeed,
      followServer: placing.followServer,
      refresh: placing.refresh,
      signal: placement.signal,
      onFailed: () => playConversationHaptic('failed'),
    })) ?? false;

  placedConversation.finish(placement);

  if (placement.signal.aborted) return 'aborted';

  return started ? 'started' : 'failed';
}

const endTimeoutMs = 10_000;

function usePlacing(serverId: string, resumeFeed: () => void): Placing {
  const pinServer = useContext(PinConversationServerContext);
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
    followServer: () => pinServer(serverId),
  };
}

// A provider that cannot be read ends the placement it was read for, as a failed offer does.
async function armOrRelease(
  placement: ConversationPlacement,
  connection: ConversationConnection,
  arm: () => Promise<void>,
): Promise<void> {
  try {
    await arm();
  } catch (error) {
    placedConversation.finish(placement);
    connection.close();
    throw error;
  }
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
) => Promise<ReopenOutcome> {
  const { id: serverId } = useServerScope();
  const placing = usePlacing(serverId, resumeFeed);
  const trpc = useTRPC();
  const cache = useQueryClient();
  const client = useTRPCClient();

  return async (sessionId, mutes, replaceConversationId) => {
    if (!connection) return Promise.resolve('aborted');

    const update = cache.getQueryData<ConversationUpdate>(
      trpc.conversation.updates.subscriptionOptions().queryKey,
    );

    const status = cache.getQueryData<ConversationStatus>(
      trpc.conversation.status.queryKey(),
    );

    const cachedProvider =
      update?.provider === undefined ? status?.provider : update.provider;

    // Placed before the provider is read, so the call shows as connecting from the press.
    const placement = placedConversation.place(serverId, sessionId);

    await armOrRelease(placement, connection, () =>
      armPcmIfNeeded(connection, cachedProvider, () =>
        client.conversation.getSettings.query({}).then((s) => s.provider),
      ),
    );

    return placeCall(placement, connection, {
      ...placing,
      ...(mutes && { mutes }),
      ...(replaceConversationId && { replaceConversationId }),
    });
  };
}
