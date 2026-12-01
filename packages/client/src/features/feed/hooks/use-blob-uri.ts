import type { BlobRef } from '@repo/contracts';
import { useCallback, useSyncExternalStore } from 'react';
import type { BlobUrl } from '#features/connection';

const nobody = (): void => {};

const nothing = (): string => '';

/*
 * A Blob's URL, empty until it arrives. Only the readers of that one Blob draw again when it does, and a read that
 * `watch` started stops when the last of them leaves.
 */
export function useBlobUri(url: BlobUrl, blob: BlobRef | undefined): string {
  const blobId = blob?.blobId;

  const subscribe = useCallback(
    (changed: () => void): (() => void) =>
      blobId === undefined ? nobody : (url.watch?.(blobId, changed) ?? nobody),
    [url, blobId],
  );

  return useSyncExternalStore(subscribe, blob ? () => url(blob) : nothing);
}
