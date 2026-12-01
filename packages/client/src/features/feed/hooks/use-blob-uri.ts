import type { BlobRef, ImageContent } from '@repo/contracts';
import { useCallback, useSyncExternalStore } from 'react';

// `watch` is there when an image's URL arrives later: it starts the read and tells the readers of that one Blob, and no others, to ask again.
export interface ImageUrl {
  (blob: BlobRef): string;
  watch?: (blobId: string, changed: () => void) => () => void;
}

const nobody = (): void => {};

// One image's URL. When it arrives, only the images of this Blob draw again, not every row of the Feed.
export function useBlobUri(loadImage: ImageUrl, image: ImageContent): string {
  const { blob } = image;
  const { blobId } = blob;

  const subscribe = useCallback(
    (changed: () => void): (() => void) =>
      loadImage.watch?.(blobId, changed) ?? nobody,
    [loadImage, blobId],
  );

  return useSyncExternalStore(subscribe, () => loadImage(blob));
}
