import type {
  FeedUpdate,
  ConversationPartial,
  VoiceSpeaker,
} from '@repo/contracts';
import type { AnyActorRef } from 'xstate';
import type { FeedEvent } from '../feed';
import { sessionActorId } from '../sessions';
import type { ConversationProviderEvent } from './provider';

export type TranscriptEvent = Extract<
  ConversationProviderEvent,
  { type: 'person.transcript' | 'voice.transcript' }
>;

export const isTranscript = (
  event: ConversationProviderEvent,
): event is TranscriptEvent =>
  event.type === 'person.transcript' || event.type === 'voice.transcript';

const speakerOf = (event: TranscriptEvent): VoiceSpeaker =>
  event.type === 'person.transcript' ? 'person' : 'voice';

const kinds = {
  person: 'person_transcript',
  voice: 'voice_transcript',
} as const satisfies Record<VoiceSpeaker, FeedUpdate['sessionUpdate']>;

// The Feed row a transcript's final words are stored as; its partials carry the same id, so the App draws them as one row.
const rowIdOf = (conversationId: string, event: TranscriptEvent): string =>
  `${conversationId}:${speakerOf(event)}:${event.id}`;

// What is being said now, one entry per speaker: a partial replaces its speaker's, a final clears it. A read-out is drawn like any other voice words.
export function withTranscript(
  partials: ConversationPartial[],
  call: { conversationId: string },
  event: TranscriptEvent,
): ConversationPartial[] {
  const speaker = speakerOf(event);
  const others = partials.filter((partial) => partial.speaker !== speaker);

  if (event.final)
    return partials.filter(
      (partial) => partial.speaker !== speaker || partial.id !== event.id,
    );

  const { id, text } = event;
  const rowId = rowIdOf(call.conversationId, event);

  return [...others, { speaker, id, rowId, text }].toSorted((a, b) =>
    a.speaker.localeCompare(b.speaker),
  );
}

// A final transcript as the Feed row it is stored as. Rows land in the order the Feed actor receives them, so they interleave with the Turn's rows as spoken.
const transcriptUpdate = (
  conversationId: string,
  event: TranscriptEvent,
): FeedUpdate => ({
  id: rowIdOf(conversationId, event),
  sessionUpdate: kinds[speakerOf(event)],
  messageId: event.id,
  state: 'settled',
  content: [{ type: 'text', text: event.text }],
});

const transcriptRow = (
  conversationId: string,
  event: TranscriptEvent,
): Extract<FeedEvent, { type: 'feed.change' }> => ({
  type: 'feed.change',
  turnId: null,
  blobs: [],
  change: { type: 'upsert', update: transcriptUpdate(conversationId, event) },
});

interface ActorLookup {
  get: (systemId: string) => AnyActorRef | undefined;
}

const feedOf = (
  system: ActorLookup,
  sessionId: string,
): AnyActorRef | undefined =>
  system.get(sessionActorId(sessionId))?.getSnapshot().children.feed;

/*
 * The voice reading an Agent's result aloud (ADR-0064), from the hand-over until the person speaks again. Its words are
 * stored and drawn like the voice's own; the read-out is tracked so the Server can log it and confirm the result was said.
 */
export type ReadOut = {
  spared: string | null;
  // For the Server's log: when the relay handed the voice the result, and whether the voice has begun saying it.
  handedAt: number;
  begun: boolean;
  // Result text handed over in this read-out. A voice transcript that repeats one is the same sentence, already in the Feed.
  lines: string[];
  completion?: {
    turnId: string;
    voiceId: string | null;
    spared: string | null;
  };
};

// The read-out that starts when the relay hands the voice a result; a result handed over during one continues it.
interface HandedResult {
  now: number;
  turnId?: string;
  text?: string;
}

const withLine = (readOut: ReadOut, text: string | undefined): ReadOut =>
  text === undefined
    ? readOut
    : { ...readOut, lines: [...readOut.lines, text] };

export const readOutFrom = (
  readOut: ReadOut | null,
  partials: readonly ConversationPartial[],
  { now, turnId, text }: HandedResult,
): ReadOut => {
  const current: ReadOut = withLine(
    readOut ?? {
      spared: voiceSaying(partials),
      handedAt: now,
      begun: false,
      lines: [],
    },
    text,
  );

  if (!turnId || current.completion?.turnId === turnId) return current;

  return {
    ...current,
    completion: {
      turnId,
      voiceId: null,
      spared: current.completion?.voiceId ?? voiceSaying(partials),
    },
  };
};

// The voice said a result verbatim. The Agent's row already shows that sentence.
export function repeatsResult(
  readOut: ReadOut | null,
  event: TranscriptEvent,
): boolean {
  if (readOut === null || speakerOf(event) !== 'voice' || !event.final)
    return false;

  return spokenCovers(readOut, event.text);
}

// A voice partial of a result just handed over. Drawing it puts the same sentence under the Agent's row.
const coversLine = (readOut: ReadOut | null, text: string): boolean => {
  const spoken = text.trim();

  if (readOut === null || spoken.length === 0) return false;

  return readOut.lines.some((line) => line.trim().startsWith(spoken));
};

const spokenCovers = (readOut: ReadOut, text: string): boolean => {
  const spoken = text.trim();

  return (
    spoken.length > 0 && readOut.lines.some((line) => line.trim() === spoken)
  );
};

// Partials of a handed result stay off the Feed. Any other transcript is kept as before.
export function partialsAfterReadOut(
  partials: readonly ConversationPartial[],
  heard: {
    call: { conversationId: string };
    readOut: ReadOut | null;
    event: TranscriptEvent;
  },
): ConversationPartial[] {
  const { call, readOut, event } = heard;

  if (speakerOf(event) === 'voice' && coversLine(readOut, event.text))
    return partials.filter(
      (partial) => partial.speaker !== 'voice' || partial.id !== event.id,
    );

  return withTranscript(partials, call, event);
}

// The id of the voice's words still being said, if any.
const voiceSaying = (partials: readonly ConversationPartial[]): string | null =>
  partials.find(({ speaker }) => speaker === 'voice')?.id ?? null;

const isReadOut = (readOut: ReadOut | null, event: TranscriptEvent): boolean =>
  readOut !== null &&
  speakerOf(event) === 'voice' &&
  event.id !== readOut.spared;

export function readOutAfter(
  readOut: ReadOut | null,
  event: TranscriptEvent,
): ReadOut | null {
  if (speakerOf(event) === 'person') return null;

  if (!readOut || !isReadOut(readOut, event)) return readOut;
  const { completion } = readOut;

  if (
    completion?.voiceId === null &&
    event.id !== completion.spared &&
    event.text.trim()
  )
    return {
      ...readOut,
      begun: true,
      completion: { ...completion, voiceId: event.id },
    };

  return { ...readOut, begun: true };
}

// A read-out the voice has not begun is logged once: when it begins, or when the person speaks first.
export function readOutLogLine(
  readOut: ReadOut | null,
  event: TranscriptEvent,
  now: number,
): string | null {
  if (readOut === null || readOut.begun) return null;
  const waited = now - readOut.handedAt;

  if (speakerOf(event) === 'person')
    return `the person spoke ${waited} ms after a hand-over the voice had not begun reading out`;

  return isReadOut(readOut, event)
    ? `the voice began the read-out ${waited} ms after the hand-over`
    : null;
}

// A running call as its transcript is kept: where it is stored.
export type HearingCall = {
  conversationId: string;
  sessionId: string;
  log: (line: string) => void;
};

// Stores a final transcript in the Session's Feed. A Session that is gone keeps nothing.
export function storeTranscript(
  system: ActorLookup,
  call: HearingCall,
  event: TranscriptEvent,
): void {
  // Final words are kept; words still changing are live state.
  if (!event.final) return;

  const rowId = rowIdOf(call.conversationId, event);

  const rejected = (cause: unknown): void =>
    call.log(
      `could not write transcript ${rowId} in Session ${call.sessionId}: ${String(cause)}`,
    );

  const feed = feedOf(system, call.sessionId);

  if (feed?.getSnapshot().status !== 'active')
    return rejected('Feed unavailable');

  const change: FeedEvent = {
    ...transcriptRow(call.conversationId, event),
    committed: { resolve: () => {}, reject: rejected, waitForRetry: true },
  };

  feed.send(change);
}
