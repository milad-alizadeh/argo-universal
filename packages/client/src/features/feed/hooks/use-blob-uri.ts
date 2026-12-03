import type { BlobRef, ImageContent } from '@repo/contracts';
import { useCallback, useSyncExternalStore } from 'react';

// `watch` is there when an image's URL arrives later: it starts the read and tells the readers of that one Blob, and no others, to ask again.
export interface ImageUrl {
  (blob: BlobRef): string;
  watch?: (blobId: string, changed: () => void) => () => void;
  failed?: (blobId: string) => boolean;
}

const nobody = (): void => {};

const nothing = (): string => '';

/*
 * A Blob's URL, empty while there is no Blob yet. When it arrives, only the readers of this Blob draw again, not every
 * row of the Feed, and a read that `watch` started stops when the last of them leaves.
 */
export function useBlobRefSource(
  loadImage: ImageUrl,
  blob: BlobRef | undefined,
): string | null {
  const blobId = blob?.blobId;

  const subscribe = useCallback(
    (changed: () => void): (() => void) =>
      blobId === undefined
        ? nobody
        : (loadImage.watch?.(blobId, changed) ?? nobody),
    [loadImage, blobId],
  );

  return useSyncExternalStore(
    subscribe,
    blob
      ? () => loadImage(blob) || (loadImage.failed?.(blob.blobId) ? null : '')
      : nothing,
  );
}

export const useBlobRefUri = (
  loadImage: ImageUrl,
  blob: BlobRef | undefined,
): string => useBlobRefSource(loadImage, blob) ?? '';

// One image's URL.
export const useBlobUri = (loadImage: ImageUrl, image: ImageContent): string =>
  useBlobRefUri(loadImage, image.blob);
