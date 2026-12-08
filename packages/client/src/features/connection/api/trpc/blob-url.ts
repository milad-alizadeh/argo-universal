import { type BlobRef, blobPath } from '@repo/contracts';
import { pluginAssetPath } from '@repo/contracts/plugins/assets';
import type {
  MediaAsset,
  MediaUrl,
} from '@repo/kit/primitives/content/media-url';
import { createContext, useContext, useMemo } from 'react';
import { ChannelMedia, videoStartPath } from '../channel/channel-media';
import { createMediaStore } from '../channel/media-store';
import { serverHttpUrl } from './create-trpc-client';

/*
 * `watch` is there when the URL arrives later: it starts the read, tells the readers of this one Blob, and no others, to ask again, and stops the read when the last of them leaves.
 * `preload` is for a caller that cannot watch, such as a card drawn once.
 */
export interface BlobUrl {
  (blob: BlobRef): string;
  watch?: (blobId: string, changed: () => void, mime?: string) => () => void;
  failed?: (blobId: string, mime?: string) => boolean;
  preload?: (blob: BlobRef) => void;
}

export const BlobUrlContext = createContext<BlobUrl | null>(null);

/*
 * Where a stored video plays from: the Server's `/blobs/:id` route on this Device, which serves ranges so the player seeks,
 * or, for a paired Server, a file the channel writes a part at a time and that reads as empty until it is whole.
 */
export const VideoUrlContext = createContext<BlobUrl | null>(null);

/*
 * Where a video's first frame is drawn from when the Server made no poster: its first bytes, read in one range from the
 * Server on this Device or through a paired Server's channel. A player given the whole file reads far more than a frame.
 */
export const VideoStartUrlContext = createContext<BlobUrl | null>(null);

export function useVideoStartUrl(): BlobUrl {
  const videoStartUrl = useContext(VideoStartUrlContext);

  if (!videoStartUrl) throw new Error('useVideoStartUrl needs AppProviders');

  return videoStartUrl;
}

export function useVideoUrl(): BlobUrl {
  const videoUrl = useContext(VideoUrlContext);

  if (!videoUrl) throw new Error('useVideoUrl needs AppProviders');

  return videoUrl;
}

// How a Blob's bytes are read from the Server: its `/blobs/:id` route, over the channel for a paired Server.
export type BlobRead = (path: string, init?: RequestInit) => Promise<Response>;

export const BlobReadContext = createContext<BlobRead | null>(null);

export function useBlobRead(): BlobRead {
  const read = useContext(BlobReadContext);

  if (!read) throw new Error('useBlobRead needs AppProviders');

  return read;
}

const startOf = (blobId: string, mime?: string): string =>
  videoStartPath(blobPath(blobId), mime);

// The first bytes of each video `media` reads, kept apart from the whole file.
function videoStartUrl(media: ChannelMedia): BlobUrl {
  return Object.assign(
    (blob: BlobRef) => media.urlFor(startOf(blob.blobId, blob.mime)),
    {
      watch: (blobId: string, changed: () => void, mime?: string) =>
        media.watch(startOf(blobId, mime), changed),
      failed: (blobId: string, mime?: string) =>
        media.failedFor(startOf(blobId, mime)),
    },
  );
}

// The Server on this Device has URLs for its Blobs, but a video's start is still read as one range and held on the Device.
export const createVideoStartUrl = (
  read: BlobRead,
  serverId: string,
): BlobUrl => videoStartUrl(new ChannelMedia(read, createMediaStore(serverId)));

// Where an image the Server stores is fetched: its `/blobs/:id` route, or a story's mock.
export function useBlobUrl(): BlobUrl {
  const blobUrl = useContext(BlobUrlContext);

  if (!blobUrl) throw new Error('useBlobUrl needs AppProviders');

  return blobUrl;
}

// The Server serves blobs over HTTP beside tRPC, on its WebSocket address.
export function createServerBlobUrl(serverUrl: string): BlobUrl {
  return (blob) => serverHttpUrl(serverUrl, blobPath(blob.blobId));
}

// A Blob's bytes over HTTP from the Server on this Device, as the channel reads them for a paired Server.
export function createServerBlobRead(serverUrl: string): BlobRead {
  return (path, init) => fetch(serverHttpUrl(serverUrl, path), init);
}

// A Plugin's video or audio streams from the Server's asset route, never from the Plugin's host.
export function createServerMediaUrl(serverUrl: string): MediaUrl {
  return (asset) => serverHttpUrl(serverUrl, pluginAssetPath(asset));
}

export interface ServerUrls {
  blobUrl: BlobUrl;
  videoUrl: BlobUrl;
  videoStartUrl: BlobUrl;
  mediaUrl: MediaUrl;
}

/*
 * A paired Server has no URL for a Blob or an asset, so its images come out of its channel instead and read as empty until they have arrived (ADR-0045).
 * What arrives is kept on the Device under `serverId`, apart from every other Server's, until that Server is removed.
 */
export function useChannelUrls(
  read: typeof fetch | undefined,
  serverId: string,
): ServerUrls | undefined {
  const media = useMemo(
    () => read && new ChannelMedia(read, createMediaStore(serverId)),
    [read, serverId],
  );

  // Stable, so an arriving image does not hand every reader new functions; each reader watches its own path.
  return useMemo(
    () =>
      media && {
        blobUrl: Object.assign(
          (blob: BlobRef) => media.urlFor(blobPath(blob.blobId)),
          {
            watch: (blobId: string, changed: () => void) =>
              media.watch(blobPath(blobId), changed),
            failed: (blobId: string) => media.failedFor(blobPath(blobId)),
            preload: (blob: BlobRef) => media.preload(blobPath(blob.blobId)),
          },
        ),
        videoUrl: Object.assign(
          (blob: BlobRef) => media.urlFor(blobPath(blob.blobId), blob.mime),
          {
            watch: (blobId: string, changed: () => void, mime?: string) =>
              media.watchInParts(blobPath(blobId), changed, mime),
          },
        ),
        videoStartUrl: videoStartUrl(media),
        mediaUrl: Object.assign(
          (asset: MediaAsset) => media.urlFor(pluginAssetPath(asset)),
          {
            keyOf: (asset: MediaAsset) => pluginAssetPath(asset),
            watch: (path: string, changed: () => void) =>
              media.watch(path, changed),
          },
        ),
      },
    [media],
  );
}
