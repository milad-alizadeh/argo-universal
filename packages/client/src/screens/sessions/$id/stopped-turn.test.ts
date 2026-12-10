import {
  type ContentBlock,
  emptyPromptQueue,
  QueuedPromptId,
  type StopReason,
  type TurnEnd,
} from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { FeedViewItem } from '#features/feed';
import { stoppedTurn as stoppedEnding } from '../../../features/feed/components/turn-end/turn-end.mocks';
import { stoppedTurn, stoppedTurnCopy } from './stopped-turn';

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

const sentPrompt: FeedViewItem = {
  type: 'row',
  row: {
    id: 'sent-prompt',
    sessionId,
    position: position + 2,
    revision: revision + 2,
    turnId: 'later',
    state: 'settled',
    sessionUpdate: 'prompt_message',
    messageId: 'sent-prompt',
    content,
    _meta: {
      argo: { sender: { type: 'session', sessionId: 'other', title: 'Other' } },
    },
  },
};

const restartMessage = 'The Server restarted during this Turn';

const interruptionDisclosure: FeedViewItem = {
  type: 'row',
  row: {
    id: `${turnId}:interrupted`,
    sessionId,
    position: position + 2,
    revision: revision + 2,
    turnId,
    state: 'settled',
    sessionUpdate: 'notice',
    severity: 'warning',
    title: 'Output may be missing',
    description: 'The Turn was interrupted, so its output may be missing.',
  },
};

const ended = (
  stopReason: StopReason,
  options: { inTurn?: string; end?: Partial<TurnEnd> } = {},
): FeedViewItem => ({
  ...stoppedEnding,
  row: { ...stoppedEnding.row, turnId: options.inTurn ?? turnId },
  end: { ...stoppedEnding.end, ...options.end, stopReason },
});

describe('stoppedTurn', () => {
  it.each([
    'error',
    'cancelled',
    'max_tokens',
    'max_turn_requests',
    'refusal',
  ] as const)(
    'offers the prompt of a Turn that stopped early with %s',
    (stopReason) => {
      const ending = ended(stopReason);

      expect(stoppedTurn([prompt, ending], idle)).toEqual({
        ending,
        prompt: content,
      });
    },
  );

  it('offers the prompt when a Server restart appends an interruption disclosure after turn_end', () => {
    const ending = ended('error', {
      end: {
        error: {
          code: 'interrupted',
          message: restartMessage,
        },
      },
    });

    expect(stoppedTurn([prompt, ending, interruptionDisclosure], idle)).toEqual(
      {
        ending,
        prompt: content,
      },
    );
  });

  it.each(['end_turn', 'auth_required'] as const)(
    'offers nothing after a Turn that ended with %s',
    (stopReason) => {
      expect(stoppedTurn([prompt, ended(stopReason)], idle)).toBeUndefined();
    },
  );

  it.each([
    ['user prompt', 'error', prompt],
    ['sent prompt', 'cancelled', sentPrompt],
  ] as const)(
    'offers nothing once a newer %s follows the ending',
    (_label, stopReason, next) => {
      expect(
        stoppedTurn([prompt, ended(stopReason), next], idle),
      ).toBeUndefined();
    },
  );

  // 2026-12-07: a Turn the person did not prompt, such as one started by the Conversation, was cut off by a Server restart, and every Retry sent the person's last photo again.
  it("offers nothing when the stopped Turn did not start with the person's prompt", () => {
    const earlierTurn = {
      ...prompt,
      row: { ...prompt.row, turnId: 'earlier' },
    };

    expect(
      stoppedTurn(
        [earlierTurn, ended('end_turn', { inTurn: 'earlier' }), ended('error')],
        idle,
      ),
    ).toBeUndefined();
  });

  // A retried prompt waits outside the Feed while the queue is paused, so the stopped Turn stays last; a second Retry would queue it again.
  it.each(['error', 'cancelled'] as const)(
    'offers nothing for %s while a Prompt is queued',
    (stopReason) => {
      const queued = {
        items: [
          { id: QueuedPromptId.parse('retried'), revision: 0, prompt: content },
        ],
        pauseReason: 'Server restarted',
      };

      expect(stoppedTurn([prompt, ended(stopReason)], queued)).toBeUndefined();
    },
  );

  it.each(['error', 'cancelled'] as const)(
    'offers nothing for %s when the prompt is on an older page',
    (stopReason) => {
      expect(stoppedTurn([ended(stopReason)], idle)).toBeUndefined();
    },
  );
});

describe('stoppedTurnCopy', () => {
  const base: Omit<TurnEnd, 'stopReason'> = {
    error: null,
    durationMs: 80_000,
  };

  it('describes an error ending with its message when present', () => {
    expect(
      stoppedTurnCopy({
        ...base,
        stopReason: 'error',
        error: {
          code: 'interrupted',
          message: restartMessage,
        },
      }),
    ).toEqual({
      tone: 'danger',
      reason: restartMessage,
    });
  });

  it('omits the reason for an error ending with no message', () => {
    expect(stoppedTurnCopy({ ...base, stopReason: 'error' })).toEqual({
      tone: 'danger',
      reason: undefined,
    });
  });

  it('describes a user-stopped Turn as neutral with elapsed time', () => {
    expect(stoppedTurnCopy({ ...base, stopReason: 'cancelled' })).toEqual({
      title: 'Turn stopped',
      tone: 'neutral',
      reason: 'You stopped after 1m 20s',
    });
  });

  it('describes a Permission denial cancellation', () => {
    expect(
      stoppedTurnCopy({
        ...base,
        stopReason: 'cancelled',
        permissionDenied: true,
      }),
    ).toEqual({
      title: 'Turn stopped',
      tone: 'neutral',
      reason: 'You denied a Permission request',
    });
  });

  it.each([
    ['max_tokens', { tone: 'warning', reason: 'Stopped at the output limit' }],
    [
      'max_turn_requests',
      { tone: 'warning', reason: 'Stopped after too many steps in one Turn' },
    ],
    ['refusal', { tone: 'neutral', reason: 'The Agent declined this request' }],
  ] as const)('describes %s endings', (stopReason, expected) => {
    expect(stoppedTurnCopy({ ...base, stopReason })).toEqual(expected);
  });
});
