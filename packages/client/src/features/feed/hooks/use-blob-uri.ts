import type { BlobRef } from '@repo/contracts';
import { useCallback, useSyncExternalStore } from 'react';
import type { BlobUrl } from '#features/connection';

export type ImageUrl = BlobUrl;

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
  const mime = blob?.mime;

  const subscribe = useCallback(
    (changed: () => void): (() => void) =>
      blobId === undefined
        ? nobody
        : (loadImage.watch?.(blobId, changed, mime) ?? nobody),
    [loadImage, blobId, mime],
  );

  return useSyncExternalStore(
    subscribe,
    blob
      ? () =>
          loadImage(blob) ||
          (loadImage.failed?.(blob.blobId, blob.mime) ? null : '')
      : nothing,
  );
}

export const useBlobRefUri = (
  loadImage: ImageUrl,
  blob: BlobRef | undefined,
): string => useBlobRefSource(loadImage, blob) ?? '';
