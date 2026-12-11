import { describe, expect, it } from 'vitest';
import {
  startConversationWork,
  type ConversationWork,
} from '#mocks/conversation-work';

const job = "What's the question";

const answer = 'The Session asks two questions. Drop the fold chevron?';

const spoken = (work: ConversationWork): string[] =>
  work.provider.call.sent.flatMap((message) =>
    message.kind === 'tell' && message.delivery === 'speak'
      ? [message.text]
      : [],
  );

describe('a result said while the Turn runs on', () => {
  it('is read out when the Agent says it, not when its Turn ends', async () => {
    const release = Promise.withResolvers<void>();

    const work = await startConversationWork([
      {
        prompt: job,
        messages: [`[COMPLETE] ${answer}`],
        holdUntil: release.promise,
      },
    ]);

    try {
      await work.start();
      work.provider.call.requestWork('r1', job);

      await expect.poll(() => spoken(work)).toContain(answer);
      expect(await work.turnEnds()).toHaveLength(1);
    } finally {
      release.resolve();
    }
  });
});
