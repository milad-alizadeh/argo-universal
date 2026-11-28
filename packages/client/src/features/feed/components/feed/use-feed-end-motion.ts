import { type FeedEndMotion, followEnd } from './feed-end-motion';
import type { ListRef } from './keep-place';

export function useFeedEndMotion(
  _list: ListRef,
  _enabled: boolean,
  _followsLiveRows: boolean,
  _conversationActive: boolean,
): FeedEndMotion {
  return followEnd;
}
