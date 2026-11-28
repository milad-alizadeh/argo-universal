import type { MaintainScrollAtEndOptions } from '@legendapp/list/react-native';

export type FeedEndMotion = MaintainScrollAtEndOptions;

export type FeedLiveFollow = 'conversation' | 'turn';

// The Feed follows the viewport and Composer as well as the rows (#1811).
export const followEnd = {
  on: { layout: true, footerLayout: true, dataChange: true, itemLayout: true },
};

export const followViewport = { on: { layout: true, footerLayout: true } };

// Follow new keys even when their size matches the estimate. Follow later growth by its measured layout.
const animatedFollowEnd: FeedEndMotion = {
  animated: true,
  on: { layout: true, footerLayout: true, dataAppend: true, itemLayout: true },
};

const animatedConversationFollow: FeedEndMotion = {
  ...animatedFollowEnd,
  retargetOnGrowth: true,
};

export function iosFeedEndMotion(
  reduced: boolean,
  liveFollow?: FeedLiveFollow,
): FeedEndMotion {
  if (!liveFollow || reduced) return followEnd;

  return liveFollow === 'conversation'
    ? animatedConversationFollow
    : animatedFollowEnd;
}
