import type { ContentBlock } from '@repo/contracts';
import type { FeedViewItem } from '#features/feed';

type TurnEnding = Extract<FeedViewItem, { type: 'turn_end' }>;

export interface StoppedTurn {
  ending: TurnEnding;
  prompt: ContentBlock[];
  turnId: string;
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

const turnOf = (item: FeedViewItem): string | null | undefined =>
  item.type === 'row' ? item.row.turnId : undefined;

// Only the person's own prompt of the stopped Turn: a Turn another sender started has none, and an older prompt of the person's ran already.
function withPrompt(
  ending: TurnEnding,
  earlier: readonly FeedViewItem[],
): StoppedTurn | undefined {
  const { turnId } = ending.row;

  const message =
    turnId &&
    earlier.findLast((item) => isPrompt(item) && turnOf(item) === turnId);

  return message ? { ending, prompt: promptOf(message), turnId } : undefined;
}

// The Feed's last Turn when it ended in an error, with the prompt that began it. A prompt on an older page, or a Turn already retried, leaves nothing to retry.
export function stoppedTurn(
  items: readonly FeedViewItem[],
  retriedTurnId?: string,
): StoppedTurn | undefined {
  const at = items.findLastIndex(isTurnEdge);
  const ending = items[at];

  return isErrorEnding(ending) && ending.row.turnId !== retriedTurnId
    ? withPrompt(ending, items.slice(0, at))
    : undefined;
}
