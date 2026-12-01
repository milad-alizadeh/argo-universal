import { storyPosterUri } from './feed-media.mocks';
import type { VideoThumbnailProps } from './video-thumbnail';

type Fixture = Omit<VideoThumbnailProps, 'onPress'>;

export const landscape = {
  name: 'checkout-flow.mov',
  poster: storyPosterUri,
  durationSeconds: 42,
  orientation: 'landscape',
} satisfies Fixture;

export const portrait = {
  name: 'Simulator Screen Recording.mov',
  poster: storyPosterUri,
  durationSeconds: 75,
  orientation: 'portrait',
} satisfies Fixture;

export const square = {
  name: 'avatar-loop.mp4',
  poster: storyPosterUri,
  durationSeconds: 8,
  orientation: 'square',
} satisfies Fixture;

export const hour = {
  name: 'all-hands.mp4',
  poster: storyPosterUri,
  durationSeconds: 3725,
  orientation: 'landscape',
} satisfies Fixture;

export const nameOnly = {
  name: 'checkout-flow.mov',
  orientation: 'landscape',
} satisfies Fixture;

export const hosted = {
  name: 'Designing for the Dynamic Island',
  poster: storyPosterUri,
  caption: 'YouTube',
  orientation: 'landscape',
} satisfies Fixture;
