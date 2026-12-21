import type { ContentAssemblyInput } from './assembly';
import { createScopedFeedRowId } from './identity';

export type MessageKind = 'agent_message' | 'agent_thought';

export type MessageStream = {
  id: string;
  acpSessionId: string;
  upstreamId: string | null;
  turnId: string | null;
  position: number;
};

export type MessageStreams = Partial<Record<MessageKind, MessageStream>>;

const matchesLocalMessageScope = (
  stream: MessageStream,
  input: ContentAssemblyInput,
): boolean =>
  stream.turnId === input.turnId && stream.acpSessionId === input.acpSessionId;

// An idless message or thought continues only while it is the newest row: text after a Tool call or any other row starts the next one.
const isNewestRow = (
  stream: MessageStream,
  input: ContentAssemblyInput,
): boolean => stream.position === input.feed.nextPosition - 1;

const canContinueLocalMessage = (
  stream: MessageStream | undefined,
  input: ContentAssemblyInput,
): stream is MessageStream => {
  if (!stream) return false;

  return (
    stream.upstreamId === null &&
    matchesLocalMessageScope(stream, input) &&
    isNewestRow(stream, input)
  );
};

// The rows the Conversation writes for what the person and the voice say; the Agent never writes them.
const transcriptKinds: ReadonlySet<string> = new Set([
  'person_transcript',
  'voice_transcript',
]);

/*
 * A transcript row lands in the Feed while the Agent may be mid-message. The Agent did not move on, so a message that
 * was the newest row before it stays the newest for its next idless chunk.
 */
export const streamsPastTranscript = (
  streams: MessageStreams,
  sessionUpdate: string,
  placed: { before: number; after: number },
): MessageStreams => {
  if (!transcriptKinds.has(sessionUpdate) || placed.after === placed.before)
    return streams;

  return Object.fromEntries(
    Object.entries(streams).map(([kind, stream]) => [
      kind,
      stream.position === placed.before - 1
        ? { ...stream, position: placed.after - 1 }
        : stream,
    ]),
  );
};

const createMessageStream = (
  input: ContentAssemblyInput,
  kind: MessageKind,
  upstreamId: string | null,
): MessageStream => ({
  id: createScopedFeedRowId({
    acpSessionId: input.acpSessionId,
    kind,
    upstreamId: upstreamId ?? undefined,
    localPosition: input.feed.nextPosition,
  }),
  acpSessionId: input.acpSessionId,
  upstreamId,
  turnId: input.turnId,
  position: input.feed.nextPosition,
});

const selectLocalMessageStream = (
  input: ContentAssemblyInput,
  kind: MessageKind,
): MessageStream => {
  const previous = input.streams[kind];

  return canContinueLocalMessage(previous, input)
    ? previous
    : createMessageStream(input, kind, null);
};

export const selectMessageStream = (
  input: ContentAssemblyInput,
  kind: MessageKind,
  upstreamId: string | null,
): MessageStream =>
  upstreamId === null
    ? selectLocalMessageStream(input, kind)
    : createMessageStream(input, kind, upstreamId);
