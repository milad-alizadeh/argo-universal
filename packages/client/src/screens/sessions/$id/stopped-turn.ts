import {
  type ContentBlock,
  type PromptQueue,
  type StopReason,
  type TurnEnd,
} from '@repo/contracts';
import { formatElapsed } from '@repo/kit/format-elapsed';
import type { FeedViewItem } from '#features/feed';
import type { StoppedTurnCalloutProps } from '#features/sessions';

type TurnEnding = Extract<FeedViewItem, { type: 'turn_end' }>;

type EarlyStopReason = Exclude<StopReason, 'end_turn'>;

export interface StoppedTurn {
  ending: TurnEnding;
  prompt: ContentBlock[];
}

export type StoppedTurnCopy = Pick<
  StoppedTurnCalloutProps,
  'title' | 'tone' | 'reason'
>;

const promptOf = (item: FeedViewItem): ContentBlock[] =>
  item.type === 'row' && item.row.sessionUpdate === 'user_message'
    ? item.row.content
    : [];

const isPrompt = (item: FeedViewItem): boolean => promptOf(item).length > 0;

const isAnyPrompt = (item: FeedViewItem): boolean =>
  item.type === 'row' &&
  (item.row.sessionUpdate === 'user_message' ||
    item.row.sessionUpdate === 'prompt_message') &&
  item.row.content.length > 0;

const isTurnEdge = (item: FeedViewItem): boolean =>
  item.type === 'turn_end' || isAnyPrompt(item);

const isEarlyEnding = (item?: FeedViewItem): item is TurnEnding =>
  item?.type === 'turn_end' && item.end.stopReason !== 'end_turn';

const stoppedEarlyTitle = 'The Agent stopped early';

const earlyStopCopy: Record<
  EarlyStopReason,
  (end: TurnEnd) => StoppedTurnCopy
> = {
  error: (end) => ({
    title: stoppedEarlyTitle,
    tone: 'danger',
    reason: end.error?.message || undefined,
  }),
  cancelled: (end) => ({
    title: 'Turn stopped',
    tone: 'neutral',
    reason: end.permissionDenied
      ? 'You denied a Permission request'
      : `You stopped after ${formatElapsed(end.durationMs)}`,
  }),
  max_tokens: () => ({
    title: stoppedEarlyTitle,
    tone: 'warning',
    reason: 'Stopped at the output limit',
  }),
  max_turn_requests: () => ({
    title: stoppedEarlyTitle,
    tone: 'warning',
    reason: 'Stopped after too many steps in one Turn',
  }),
  refusal: () => ({
    title: stoppedEarlyTitle,
    tone: 'neutral',
    reason: 'The Agent declined this request',
  }),
  auth_required: (end) => ({
    title: stoppedEarlyTitle,
    tone: 'warning',
    reason: end.error?.message || 'Authentication required',
  }),
};

export function stoppedTurnCopy(end: TurnEnd): StoppedTurnCopy {
  if (end.stopReason === 'end_turn')
    return { title: stoppedEarlyTitle, tone: 'danger' };

  return earlyStopCopy[end.stopReason](end);
}

// A Turn another sender started has no prompt of the person's, and the person's older prompt ran already.
function withPrompt(
  ending: TurnEnding,
  earlier: readonly FeedViewItem[],
): StoppedTurn | undefined {
  const { turnId } = ending.row;

  if (!turnId) return undefined;

  const message = earlier.findLast(
    (item) =>
      item.type === 'row' && item.row.turnId === turnId && isPrompt(item),
  );

  return message && { ending, prompt: promptOf(message) };
}

/*
 * The Feed's last Turn when it stopped early or was interrupted, with the prompt that began it. A prompt on an older page leaves nothing to retry.
 * Queued work hides it: a retried prompt waits in the queue, outside the Feed, so the stopped Turn stays last and every further Retry would queue it again, on every Device.
 */
export function stoppedTurn(
  items: readonly FeedViewItem[],
  promptQueue: PromptQueue,
): StoppedTurn | undefined {
  if (promptQueue.items.length > 0) return undefined;

  const at = items.findLastIndex(isTurnEdge);
  const ending = items[at];

  return isEarlyEnding(ending)
    ? withPrompt(ending, items.slice(0, at))
    : undefined;
}
