import type { ContentBlock, PromptQueue } from '@repo/contracts';
import type { FeedViewItem } from '#features/feed';

type TurnEnding = Extract<FeedViewItem, { type: 'turn_end' }>;

export interface StoppedTurn {
  ending: TurnEnding;
  prompt: ContentBlock[];
}

const promptOf = (item: FeedViewItem): ContentBlock[] =>
  item.type === 'row' && item.row.sessionUpdate === 'user_message'
    ? item.row.content
    : [];

const isPrompt = (item: FeedViewItem): boolean => promptOf(item).length > 0;

const isTurnEdge = (item: FeedViewItem): boolean =>
  item.type === 'turn_end' || isPrompt(item);

const isErrorEnding = (item?: FeedViewItem): item is TurnEnding =>
  item?.type === 'turn_end' && item.end.stopReason === 'error';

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
 * The Feed's last Turn when it ended in an error, with the prompt that began it. A prompt on an older page leaves nothing to retry.
 * Queued work hides it: a retried prompt waits in the queue, outside the Feed, so the stopped Turn stays last and every further Retry would queue it again, on every Device.
 */
export function stoppedTurn(
  items: readonly FeedViewItem[],
  promptQueue: PromptQueue,
): StoppedTurn | undefined {
  if (promptQueue.items.length > 0) return undefined;

  const at = items.findLastIndex(isTurnEdge);
  const ending = items[at];

  return isErrorEnding(ending)
    ? withPrompt(ending, items.slice(0, at))
    : undefined;
}
