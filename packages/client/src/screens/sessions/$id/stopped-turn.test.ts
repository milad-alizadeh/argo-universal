import type { ContentBlock } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { FeedViewItem } from '#features/feed';
import { stoppedTurn as stoppedEnding } from '../../../features/feed/components/turn-end/turn-end.mocks';
import { stoppedTurn } from './stopped-turn';

const content: ContentBlock[] = [{ type: 'text', text: 'Fix the bug' }];

const { sessionId, position, revision } = stoppedEnding.row;

const turnId = 'stopped';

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

    expect(stoppedTurn([prompt, ending])).toEqual({
      ending,
      prompt: content,
      turnId,
    });
  });

  it('offers nothing after a Turn that ended any other way', () => {
    expect(stoppedTurn([prompt, ended('end_turn')])).toBeUndefined();
    expect(stoppedTurn([prompt, ended('cancelled')])).toBeUndefined();
  });

  it('offers nothing once a newer prompt follows the ending', () => {
    expect(stoppedTurn([prompt, ended('error'), prompt])).toBeUndefined();
  });

  // 2026-12-07: a Turn the person did not prompt, such as one started by the Conversation, was cut off by a Server restart, and every Retry sent the person's last photo again.
  it("offers nothing when the stopped Turn did not start with the person's prompt", () => {
    const earlierTurn = {
      ...prompt,
      row: { ...prompt.row, turnId: 'earlier' },
    };

    expect(
      stoppedTurn([earlierTurn, ended('end_turn', 'earlier'), ended('error')]),
    ).toBeUndefined();
  });

  // A retried prompt waits outside the Feed while the queue is paused, so the stopped Turn stays last; a second Retry would queue it again.
  it('offers nothing once the stopped Turn was retried', () => {
    expect(stoppedTurn([prompt, ended('error')], turnId)).toBeUndefined();
  });

  it('offers nothing when the prompt is on an older page', () => {
    expect(stoppedTurn([ended('error')])).toBeUndefined();
  });
});
