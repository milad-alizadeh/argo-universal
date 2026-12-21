import { describe, expect, it } from 'vitest';
import { messageRows } from '#mocks/conversation-feed-rows';
import {
  startConversationWork,
  type ConversationWork,
} from '#mocks/conversation-work';
import { heldSpeechTiming } from './held-speech';

/*
 * The voice's own words are stored in the Session's Feed while the Agent is still streaming its answer. Cursor streams
 * an answer with no message id, so a transcript row landing mid-answer cut it in two: the voice was handed the first
 * half, said "the update cut off mid-sentence", and the second half reached it only as background.
 */

const job = 'Is the pack fix merged';

const answer =
  'PR 411 is merged, beta seven is published, and PR 693 now pins beta seven.';

const spoken = (work: ConversationWork): string[] =>
  work.provider.call.sent.flatMap((message) =>
    message.kind === 'tell' && message.delivery === 'speak'
      ? [message.text]
      : [],
  );

const agentRows = async (work: ConversationWork): Promise<string[]> =>
  (await messageRows(work)).filter((row) => row.startsWith('agent_message'));

const speakers = [
  {
    who: 'the voice',
    speaks: (work: ConversationWork): void =>
      work.provider.call.voiceSays('Let me check on that.', 'v1'),
    row: 'voice_transcript: Let me check on that.',
  },
  {
    who: 'the person',
    speaks: (work: ConversationWork): void =>
      work.provider.call.personSays('And the other one?', 'p1'),
    row: 'person_transcript: And the other one?',
  },
];

// Streams the answer, has someone speak halfway through, and lets it finish.
async function spokenOver({
  speaks,
  row,
}: (typeof speakers)[number]): Promise<ConversationWork> {
  const release = Promise.withResolvers<void>();
  const onPaused = Promise.withResolvers<void>();

  const work = await startConversationWork([
    {
      prompt: job,
      pausedMidway: {
        message: `[COMPLETE] ${answer}`,
        release: release.promise,
        onPaused,
      },
    },
  ]);

  try {
    await work.start();
    work.provider.call.requestWork('r1', job);
    await onPaused.promise;
    // Long enough for the Engine to take the first half, well short of the wait before a message counts as quiet.
    await new Promise((resolve) => setTimeout(resolve, 100));

    speaks(work);
    await expect.poll(async () => messageRows(work)).toContain(row);
  } finally {
    release.resolve();
  }

  await expect.poll(work.turnEnds).toHaveLength(2);

  return work;
}

describe('an answer someone speaks over while it streams', () => {
  it.each(speakers)(
    'stays one Agent message when $who speaks',
    async (speaker) => {
      const work = await spokenOver(speaker);

      expect(await agentRows(work)).toEqual([`agent_message: ${answer}`]);
    },
  );

  it.each(speakers)(
    'is handed to the voice whole when $who speaks',
    async (speaker) => {
      const work = await spokenOver(speaker);

      // What the voice is told waits for the person's silence after they speak (#2811).
      await expect
        .poll(() => spoken(work), { timeout: heldSpeechTiming.quietMs + 2000 })
        .toContain(answer);
      expect(spoken(work).filter((text) => answer.startsWith(text))).toEqual([
        answer,
      ]);
    },
  );
});
