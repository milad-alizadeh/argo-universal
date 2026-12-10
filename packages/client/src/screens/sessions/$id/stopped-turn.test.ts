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

const stoppedEarlyTitle = 'The Agent stopped early';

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
    'auth_required',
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

  it('offers nothing after a Turn that completed normally', () => {
    expect(stoppedTurn([prompt, ended('end_turn')], idle)).toBeUndefined();
  });

  it('offers nothing once a newer prompt follows the ending', () => {
    expect(stoppedTurn([prompt, ended('error'), prompt], idle)).toBeUndefined();
    expect(
      stoppedTurn([prompt, ended('cancelled'), sentPrompt], idle),
    ).toBeUndefined();
  });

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
  it('offers nothing while a Prompt is queued', () => {
    const queued = {
      items: [
        { id: QueuedPromptId.parse('retried'), revision: 0, prompt: content },
      ],
      pauseReason: 'Server restarted',
    };

    expect(stoppedTurn([prompt, ended('error')], queued)).toBeUndefined();
    expect(stoppedTurn([prompt, ended('cancelled')], queued)).toBeUndefined();
  });

  it('offers nothing when the prompt is on an older page', () => {
    expect(stoppedTurn([ended('error')], idle)).toBeUndefined();
    expect(stoppedTurn([ended('cancelled')], idle)).toBeUndefined();
  });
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
      title: stoppedEarlyTitle,
      tone: 'danger',
      reason: restartMessage,
    });
  });

  it('omits the reason for an error ending with no message', () => {
    expect(stoppedTurnCopy({ ...base, stopReason: 'error' })).toEqual({
      title: stoppedEarlyTitle,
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

  it('describes output-limit, step-limit, refusal, and auth_required endings', () => {
    expect(stoppedTurnCopy({ ...base, stopReason: 'max_tokens' })).toEqual({
      title: stoppedEarlyTitle,
      tone: 'warning',
      reason: 'Stopped at the output limit',
    });
    expect(
      stoppedTurnCopy({ ...base, stopReason: 'max_turn_requests' }),
    ).toEqual({
      title: stoppedEarlyTitle,
      tone: 'warning',
      reason: 'Stopped after too many steps in one Turn',
    });
    expect(stoppedTurnCopy({ ...base, stopReason: 'refusal' })).toEqual({
      title: stoppedEarlyTitle,
      tone: 'neutral',
      reason: 'The Agent declined this request',
    });
    expect(stoppedTurnCopy({ ...base, stopReason: 'auth_required' })).toEqual({
      title: stoppedEarlyTitle,
      tone: 'warning',
      reason: 'Authentication required',
    });
    expect(
      stoppedTurnCopy({
        ...base,
        stopReason: 'auth_required',
        error: { code: -32000, message: 'Sign in expired' },
      }),
    ).toEqual({
      title: stoppedEarlyTitle,
      tone: 'warning',
      reason: 'Sign in expired',
    });
  });
});
