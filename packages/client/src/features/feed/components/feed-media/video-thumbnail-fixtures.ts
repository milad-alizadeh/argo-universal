import { storyClipUri, storyPosterUri } from './feed-media.mocks';
import type { VideoThumbnailProps } from './video-thumbnail';

type Fixture = Omit<VideoThumbnailProps, 'onPress'>;

const recordingName = 'checkout-flow.mov';

export const ready = {
  name: recordingName,
  poster: storyPosterUri,
} satisfies Fixture;

// A story's args are laid over the meta's, so a missing poster is said as missing.
export const nameOnly = {
  name: recordingName,
  poster: '',
} satisfies Fixture;

// No poster could be made, so the video's own first frame draws.
export const firstFrame = {
  name: recordingName,
  poster: null,
  firstFrame: storyClipUri,
} satisfies Fixture;

export const hosted = {
  name: 'Designing for the Dynamic Island',
  poster: storyPosterUri,
  caption: 'YouTube',
} satisfies Fixture;
