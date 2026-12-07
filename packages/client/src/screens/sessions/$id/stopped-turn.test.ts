import {
  type ContentBlock,
  emptyPromptQueue,
  QueuedPromptId,
} from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { FeedViewItem } from '#features/feed';
import { stoppedTurn as stoppedEnding } from '../../../features/feed/components/turn-end/turn-end.mocks';
import { stoppedTurn } from './stopped-turn';

const content: ContentBlock[] = [{ type: 'text', text: 'Fix the bug' }];

const { sessionId, position, revision } = stoppedEnding.row;

const turnId = 'stopped';

const idle = emptyPromptQueue();

const prompt: FeedViewItem = {
  type: 'row',
  row: {
    id: 'prompt',
    sessionId,
    position,
    revision,
    turnId,
    state: 'settled',
    sessionUpdate: 'user_message',
    messageId: 'message',
    content,
  },
};

const ended = (
  stopReason: 'error' | 'end_turn' | 'cancelled',
  inTurn = turnId,
): FeedViewItem => ({
  ...stoppedEnding,
  row: { ...stoppedEnding.row, turnId: inTurn },
  end: { ...stoppedEnding.end, stopReason },
});

describe('stoppedTurn', () => {
  it('offers the prompt of a Turn that ended in an error', () => {
    const ending = ended('error');

    expect(stoppedTurn([prompt, ending], idle)).toEqual({
      ending,
      prompt: content,
    });
  });

  it('offers nothing after a Turn that ended any other way', () => {
    expect(stoppedTurn([prompt, ended('end_turn')], idle)).toBeUndefined();
    expect(stoppedTurn([prompt, ended('cancelled')], idle)).toBeUndefined();
  });

  it('offers nothing once a newer prompt follows the ending', () => {
    expect(stoppedTurn([prompt, ended('error'), prompt], idle)).toBeUndefined();
  });

  // 2026-12-07: a Turn the person did not prompt, such as one started by the Conversation, was cut off by a Server restart, and every Retry sent the person's last photo again.
  it("offers nothing when the stopped Turn did not start with the person's prompt", () => {
    const earlierTurn = {
      ...prompt,
      row: { ...prompt.row, turnId: 'earlier' },
    };

    expect(
      stoppedTurn(
        [earlierTurn, ended('end_turn', 'earlier'), ended('error')],
        idle,
      ),
    ).toBeUndefined();
  });

  // A retried prompt waits outside the Feed while the queue is paused, so the stopped Turn stays last; a second Retry would queue it again.
  it('offers nothing while a Prompt is queued', () => {
    const queued = {
      items: [
        { id: QueuedPromptId.parse('retried'), revision: 0, prompt: content },
      ],
      pauseReason: 'Server restarted',
    };

    expect(stoppedTurn([prompt, ended('error')], queued)).toBeUndefined();
  });

  it('offers nothing when the prompt is on an older page', () => {
    expect(stoppedTurn([ended('error')], idle)).toBeUndefined();
  });
});
