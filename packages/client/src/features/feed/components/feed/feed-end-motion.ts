import type { MaintainScrollAtEndOptions } from '@legendapp/list/react-native';

export type FeedEndMotion = MaintainScrollAtEndOptions;

export type FeedLiveFollow = 'conversation' | 'turn';

// The Feed follows the viewport and Composer as well as the rows (#1811).
export const followEnd = {
  on: { layout: true, footerLayout: true, dataChange: true, itemLayout: true },
};

export const followViewport = { on: { layout: true, footerLayout: true } };
