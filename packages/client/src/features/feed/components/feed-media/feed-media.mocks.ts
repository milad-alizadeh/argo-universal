import type { BlobRef } from '@repo/contracts';
import poster from '@repo/mocks/media/poster.jpeg';
import { Image } from 'react-native';
import { recordedImageUrl } from '../../../../lib/product/feed-message.mocks';
import { storyClip } from '../../../../lib/product/story-clip.mocks';
import type { FeedMedia } from '../../hooks/feed-media-context';

// Metro gives a bundled file as a number on native and as { uri } on the web; a player or an image reads the URL.
const bundledUri = (asset: number | string | { uri: string }): string => {
  if (typeof asset === 'number') {
    return Image.resolveAssetSource(asset)?.uri ?? '';
  }

  return typeof asset === 'string' ? asset : asset.uri;
};

export const storyClipUri = bundledUri(storyClip);

export const storyPosterUri = bundledUri(poster);

// An image on the web, as an Agent links one: the bundled poster at its absolute address on the dev server.
export const storyWebImageUrl = storyPosterUri.startsWith('/')
  ? `${globalThis.location.origin}${storyPosterUri}`
  : storyPosterUri;

// An address that never answers, so its image cannot load.
export const storyMissingImageUrl = 'https://images.invalid/chart.png';

export const storyServerImageUrl = 'https://images.invalid/server-image.png';

const blobOf = (blobId: string, mime: string): BlobRef => ({
  blobId,
  mime,
  bytes: 1,
});

const storyVideoBlob = blobOf('story-video', 'video/mp4');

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

const messageBlobs = new Map<string, BlobRef>([
  [storyPaths.screenshot, storyImageBlob],
  ['/Users/me/argo/A · Checkout.png', storyImageBlob],
  ['/Users/me/Desktop/Other · 2.png', storyImageBlob],
  ['/Users/me/Desktop/inline.png', storyImageBlob],
  [storyServerImageUrl, storyImageBlob],
]);

const storyImages = new Set([storyPosterBlob.blobId, storyImageBlob.blobId]);

// The poster and copied images draw the bundled poster; every other Blob is a recorded Feed image.
const storyImageUri = (blob: BlobRef | undefined): string => {
  if (!blob) return '';

  return storyImages.has(blob.blobId) ? storyPosterUri : recordedImageUrl(blob);
};

// What a story's Server knows of the media its Feed names, at once. Every stored video plays the bundled clip.
export const storyFeedMedia: FeedMedia = {
  // Every video, a recorded Attachment's among them, has the clip's poster.
  useVideoPoster: (blob) => (blob ? storyPosterBlob : undefined),
  useLocalMedia: (path) => {
    const blob = localBlobs.get(path);

    return blob ? { blob } : null;
  },
  useMessageImage: (id, href) => {
    if (!id) return;
    const blob = messageBlobs.get(href);

    return blob ? { blob } : null;
  },
  useHostedPreview: (href) =>
    href?.includes('youtu')
      ? { title: 'Designing for the Dynamic Island', image: storyPosterBlob }
      : {},
  useImageSource: storyImageUri,
  useVideoStart: (blob) => (blob ? storyClipUri : ''),
  useVideoUri: (blob) => (blob ? storyClipUri : ''),
};

// The same, from a Server that could make no poster, so each video draws its own first frame.
export const storyFeedMediaWithoutPoster: FeedMedia = {
  ...storyFeedMedia,
  useVideoPoster: (blob) => (blob ? null : undefined),
};
