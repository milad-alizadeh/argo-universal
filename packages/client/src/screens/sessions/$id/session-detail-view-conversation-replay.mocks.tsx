import type { ConversationPartial, SessionUpdate } from '@repo/contracts';
import type * as React from 'react';
import { useEffect, useState } from 'react';
import { type FeedView, keepUnchangedItems, toFeedView } from '#features/feed';
import { recordedAgentMessage } from '../../../lib/product/feed-message.mocks';
import { conversationSession } from './session-detail-view-conversation.mocks';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import {
  longFeedMock,
  longSession,
  runningHeader,
} from './session-detail-view.mocks';

// The long recorded Feed, so the replay fills a phone and follows its end.
const { snapshot, rows: history } = longFeedMock;

const last = history.at(-1);

if (!last) throw new Error('Recorded catalog needs Feed history');

const sessionId = last.sessionId;

const conversationId = 'replay-call';

const agent = recordedAgentMessage('agent-1', 'edit-and-command');

const personRowId = `${conversationId}:person:said-1`;

const voiceRowId = `${conversationId}:voice:read-1`;

const personWords =
  'Can you check whether the release build passed on iOS and the web?';

// Irregular bursts, as an Agent streams them, each after its wait: a split word, Markdown markers and a list.
const answerChunks = [
  [520, 'Checking the release.'],
  [90, ' The iOS build'],
  [260, ' passed its tests in'],
  [140, ' eleven minutes, and the web build passed in four.'],
  [300, '\n\n**Both'],
  [70, ' checks are green**'],
  [210, ' so the release can be tagged.'],
  [380, '\n\n1. Tag the release.'],
  [160, '\n2. Post the notes.'],
  [240, '\n\nTell me when to tag it.'],
] as const;

const voiceWords =
  'Both builds passed, iOS in eleven minutes and the web in four, so the release can be tagged.';

const wordsUpTo = (text: string, count: number): string =>
  text.split(' ').slice(0, count).join(' ');

const person = (text: string): SessionUpdate => ({
  id: personRowId,
  sessionId,
  position: last.position + 1,
  revision: snapshot.maxRevision + 1,
  turnId: null,
  state: 'settled',
  sessionUpdate: 'person_transcript',
  messageId: 'said-1',
  content: [{ type: 'text', text }],
});

const answer = (chunks: number, state: 'open' | 'settled'): SessionUpdate => ({
  ...agent,
  id: 'replay-answer',
  sessionId,
  position: last.position + 2,
  revision: snapshot.maxRevision + 2 + chunks,
  state,
  content: [
    {
      type: 'text',
      text: answerChunks
        .slice(0, chunks)
        .map(([, text]) => text)
        .join(''),
    },
  ],
});

const voice = (text: string): SessionUpdate => ({
  id: voiceRowId,
  sessionId,
  position: last.position + 3,
  revision: snapshot.maxRevision + 40,
  turnId: null,
  state: 'settled',
  sessionUpdate: 'voice_transcript',
  messageId: 'read-1',
  content: [{ type: 'text', text }],
});

const spoken = {
  person: { id: 'said-1', rowId: personRowId },
  voice: { id: 'read-1', rowId: voiceRowId },
} as const satisfies Record<
  ConversationPartial['speaker'],
  Pick<ConversationPartial, 'id' | 'rowId'>
>;

const saying = (
  speaker: ConversationPartial['speaker'],
  text: string,
): ConversationPartial => ({ speaker, ...spoken[speaker], text });

interface Step {
  wait: number;
  rows: SessionUpdate[];
  partials: ConversationPartial[];
  running: boolean;
}

const personWordCount = personWords.split(' ').length;

const voiceWordCount = voiceWords.split(' ').length;

// The voice starts reading out this many chunks into the answer, and says this many words a step.
const chunksBeforeReadOut = 3;

const voiceWordsPerStep = 3;

const voiceWordsAt = (step: number): number =>
  Math.min(voiceWordCount, step * voiceWordsPerStep);

// The person speaks word by word, then their words settle as a row.
const speaking: Step[] = Array.from({ length: personWordCount }, (_, word) => ({
  wait: word === 0 ? 1500 : 180,
  rows: [],
  partials: [saying('person', wordsUpTo(personWords, word + 1))],
  running: false,
}));

const said = person(personWords);

// The Agent's answer streams while the voice starts reading it out a few chunks in.
const answering: Step[] = answerChunks.map(([wait], index) => {
  const readOutStep = index + 1 - chunksBeforeReadOut;

  return {
    wait,
    rows: [said, answer(index + 1, 'open')],
    partials:
      readOutStep > 0
        ? [saying('voice', wordsUpTo(voiceWords, voiceWordsAt(readOutStep)))]
        : [],
    running: true,
  };
});

const readOutStepsDuringAnswer = answerChunks.length + 1 - chunksBeforeReadOut;

const readOutSteps = Math.ceil(voiceWordCount / voiceWordsPerStep);

// The voice finishes reading out after the answer has ended, then its words settle as a row.
const reading: Step[] = Array.from(
  { length: readOutSteps - readOutStepsDuringAnswer },
  (_, step) => ({
    wait: 220,
    rows: [said, answer(answerChunks.length, 'settled')],
    partials: [
      saying(
        'voice',
        wordsUpTo(
          voiceWords,
          voiceWordsAt(readOutStepsDuringAnswer + step + 1),
        ),
      ),
    ],
    running: false,
  }),
);

const steps: Step[] = [
  { wait: 0, rows: [], partials: [], running: false },
  ...speaking,
  { wait: 300, rows: [said], partials: [], running: true },
  ...answering,
  ...reading,
  {
    wait: 400,
    rows: [said, answer(answerChunks.length, 'settled'), voice(voiceWords)],
    partials: [],
    running: false,
  },
];

const viewOf = (rows: SessionUpdate[]): FeedView =>
  toFeedView([...history, ...rows], snapshot);

/*
 * A Session page on a Conversation, replayed as a call goes: the person's words appear as they speak and settle, the
 * Agent's answer streams in irregular bursts, and the voice reads it out at the Feed's end while it is still written.
 */
export function ConversationReplayView(): React.JSX.Element {
  const [drawing, setDrawing] = useState(() => ({
    index: 0,
    view: viewOf([]),
  }));

  const { index, view } = drawing;
  const step = steps[index];
  const next = steps[index + 1];

  useEffect(() => {
    if (!next) return;

    const timer = setTimeout(() => {
      setDrawing({
        index: index + 1,
        view: keepUnchangedItems(view, viewOf(next.rows)),
      });
    }, next.wait);

    return (): void => clearTimeout(timer);
  }, [index, next, view]);

  return (
    <FramedSessionPreview
      state="open"
      {...conversationSession}
      feed={{
        ...longSession.feed,
        sessionId,
        items: view.items,
        partials: step?.partials,
        liveHeader: step?.running ? runningHeader : null,
      }}
    />
  );
}
