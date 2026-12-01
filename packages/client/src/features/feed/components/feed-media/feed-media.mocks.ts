import type { BlobRef, VideoFacts } from '@repo/contracts';
import poster from '@repo/mocks/media/poster.jpeg';
import { Image } from 'react-native';
import { recordedImageUrl } from '../../../../lib/product/feed-message.mocks';
import { storyClip } from '../../../../lib/product/story-clip.mocks';
import type { FeedMedia } from '../../hooks/feed-media-context';

// Metro gives a bundled file as a number, which a player or an image reads by the URL it resolves to.
const bundledUri = (asset: number | string): string =>
  typeof asset === 'number'
    ? (Image.resolveAssetSource(asset)?.uri ?? '')
    : asset;

export const storyClipUri = bundledUri(storyClip);

export const storyPosterUri = bundledUri(poster);

// An image on the web, as an Agent links one: the bundled poster at its absolute address on the dev server.
export const storyWebImageUrl = storyPosterUri.startsWith('/')
  ? `${globalThis.location.origin}${storyPosterUri}`
  : storyPosterUri;

// An address that never answers, so its image cannot load.
export const storyMissingImageUrl = 'https://images.invalid/chart.png';

const blobOf = (blobId: string, mime: string): BlobRef => ({
  blobId,
  mime,
  bytes: 1,
});

export const storyVideoBlob = blobOf('story-video', 'video/mp4');

export const storyPortraitBlob = blobOf('story-portrait-video', 'video/mp4');

export const storyBareVideoBlob = blobOf('story-bare-video', 'video/quicktime');

const storyPosterBlob = blobOf('story-poster', 'image/jpeg');

const storyImageBlob = blobOf('story-image', 'image/jpeg');

// Files a story's Agent names on the Server Device, and the Blobs the Server copied them into.
export const storyPaths = {
  recording: '/Users/me/argo/recordings/checkout-flow.mov',
  screenshot: '/Users/me/argo/screenshots/settings.png',
  refused: '/Users/me/.ssh/id_ed25519.png',
} as const;

const localBlobs = new Map<string, BlobRef>([
  [storyPaths.recording, storyVideoBlob],
  [storyPaths.screenshot, storyImageBlob],
]);

const clipFacts: VideoFacts = {
  poster: storyPosterBlob,
  durationSeconds: 42,
  width: 1280,
  height: 720,
};

const videoFacts = new Map<string, VideoFacts>([
  [storyVideoBlob.blobId, clipFacts],
  [
    storyPortraitBlob.blobId,
    { ...clipFacts, durationSeconds: 75, width: 1170, height: 2532 },
  ],
  [
    storyBareVideoBlob.blobId,
    { poster: null, durationSeconds: null, width: null, height: null },
  ],
]);

const storyImages = new Set([storyPosterBlob.blobId, storyImageBlob.blobId]);

// The poster and copied images draw the bundled poster; every other Blob is a recorded Feed image.
const storyImageUri = (blob: BlobRef | undefined): string => {
  if (!blob) return '';

  return storyImages.has(blob.blobId) ? storyPosterUri : recordedImageUrl(blob);
};

// What a story's Server knows of the media its Feed names, at once. Every stored video plays the bundled clip.
export const storyFeedMedia: FeedMedia = {
  // A recorded Attachment's video has the clip's facts.
  useVideoFacts: (blob) =>
    blob ? (videoFacts.get(blob.blobId) ?? clipFacts) : undefined,
  useLocalMedia: (path) => {
    const blob = localBlobs.get(path);

    return blob ? { blob } : null;
  },
  useHostedPreview: (href) =>
    href?.includes('youtu')
      ? { title: 'Designing for the Dynamic Island', image: storyPosterBlob }
      : {},
  useImageUri: storyImageUri,
  useVideoUri: (blob) => (blob ? storyClipUri : ''),
};
