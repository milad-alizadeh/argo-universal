import { isNamed, type PageImage } from '../view/keyed-image';
import { type ImageUrl, useBlobRefUri } from './use-blob-uri';
import { useNamedImageUri } from './use-named-image-uri';

// A page's address: an attached image's Blob URL, or what an image a message names resolves to.
export function usePageUri(imageUrl: ImageUrl, page: PageImage): string {
  const attached = useBlobRefUri(
    imageUrl,
    isNamed(page) ? undefined : page.image.blob,
  );

  const named = useNamedImageUri(isNamed(page) ? page : undefined);

  return isNamed(page) ? named : attached;
}
