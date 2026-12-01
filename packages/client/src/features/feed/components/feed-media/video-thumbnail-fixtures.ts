import { storyPosterUri } from './feed-media.mocks';
import type { VideoThumbnailProps } from './video-thumbnail';

type Fixture = Omit<VideoThumbnailProps, 'onPress'>;

export const ready = {
  name: 'checkout-flow.mov',
  poster: storyPosterUri,
} satisfies Fixture;

// A story's args are laid over the meta's, so a missing poster is said as missing.
export const nameOnly = {
  name: 'checkout-flow.mov',
  poster: '',
} satisfies Fixture;

export const hosted = {
  name: 'Designing for the Dynamic Island',
  poster: storyPosterUri,
  caption: 'YouTube',
} satisfies Fixture;
