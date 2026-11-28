import {
  type FeedEndMotion,
  type FeedLiveFollow,
  followEnd,
} from './feed-end-motion';
import type { ListRef } from './keep-place';

export function useFeedEndMotion(
  _list: ListRef,
  _enabled: boolean,
  _liveFollow: FeedLiveFollow | undefined,
): FeedEndMotion {
  return followEnd;
}
