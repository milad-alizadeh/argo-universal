import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import {
  type FeedEndMotion,
  type FeedLiveFollow,
  iosFeedEndMotion,
} from './feed-end-motion';
import type { ListRef } from './keep-place';

export function useFeedEndMotion(
  _list: ListRef,
  _enabled: boolean,
  liveFollow: FeedLiveFollow | undefined,
): FeedEndMotion {
  return iosFeedEndMotion(useReducedMotionNow(), liveFollow);
}
