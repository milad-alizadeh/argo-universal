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

// `auth_required` belongs to `AuthRequiredCard` / sign-in (ADR-0004); `end_turn` completed normally.
type EarlyStopReason = Exclude<StopReason, 'end_turn' | 'auth_required'>;

export type EarlyTurnEnd = Omit<TurnEnd, 'stopReason'> & {
  stopReason: EarlyStopReason;
};

type EarlyTurnEnding = Omit<TurnEnding, 'end'> & { end: EarlyTurnEnd };

export interface StoppedTurn {
  ending: EarlyTurnEnding;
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

const isUserPrompt = (item: FeedViewItem): boolean => promptOf(item).length > 0;

const isSentPrompt = (item: FeedViewItem): boolean =>
  item.type === 'row' &&
  item.row.sessionUpdate === 'prompt_message' &&
  item.row.content.length > 0;

const isTurnEdge = (item: FeedViewItem): boolean =>
  item.type === 'turn_end' || isUserPrompt(item) || isSentPrompt(item);

const isEarlyEnding = (item?: FeedViewItem): item is EarlyTurnEnding =>
  item?.type === 'turn_end' &&
  item.end.stopReason !== 'end_turn' &&
  item.end.stopReason !== 'auth_required';

const earlyStopCopy: Record<
  EarlyStopReason,
  (end: EarlyTurnEnd) => StoppedTurnCopy
> = {
  error: (end) => ({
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
    tone: 'warning',
    reason: 'Stopped at the output limit',
  }),
  max_turn_requests: () => ({
    tone: 'warning',
    reason: 'Stopped after too many steps in one Turn',
  }),
  refusal: () => ({
    tone: 'neutral',
    reason: 'The Agent declined this request',
  }),
};

export function stoppedTurnCopy(end: EarlyTurnEnd): StoppedTurnCopy {
  return earlyStopCopy[end.stopReason](end);
}

// A Turn another sender started has no prompt of the person's, and the person's older prompt ran already.
function withPrompt(
  ending: EarlyTurnEnding,
  earlier: readonly FeedViewItem[],
): StoppedTurn | undefined {
  const { turnId } = ending.row;

  if (!turnId) return undefined;

  const message = earlier.findLast(
    (item) =>
      item.type === 'row' && item.row.turnId === turnId && isUserPrompt(item),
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
