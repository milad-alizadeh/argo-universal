import type { ContentBlock, ImageContent } from '@repo/contracts';
import type { ImageSize } from '../hooks/use-open-image-style';
import type { FeedImageSource } from './feed-media-links';
import type { LabelledImage } from './image-label';

// An image the Feed holds, keyed by its row and its place in that row's content: drawn twice, it is still one image.
export interface KeyedImage {
  key: string;
  image: ImageContent;
}

export const imageKeyAt = (rowId: string, index: number): string =>
  `${rowId}:${index}`;

// The images among a row's content blocks, in the order it holds them.
export const contentImages = (
  rowId: string,
  content: readonly ContentBlock[],
): KeyedImage[] =>
  content.flatMap((block, index) =>
    block.type === 'image'
      ? [{ key: imageKeyAt(rowId, index), image: block }]
      : [],
  );

// An image an Agent's message names by its path or address: it has no Blob until the Server copies it, so a page resolves its own URL.
export interface NamedImage {
  key: string;
  rowId: string;
  source: FeedImageSource;
  // Its size, known only when it was opened from the thumbnail that had loaded it.
  size?: ImageSize;
}

// What the open image swipes between: an attached image, or one a message names.
export type PageImage = KeyedImage | NamedImage;

export const isNamed = (page: PageImage): page is NamedImage =>
  'source' in page;

// What a page's label and frame read of it.
export const pageImage = (page: PageImage): LabelledImage =>
  isNamed(page)
    ? { name: page.source.name, blob: page.size ?? {} }
    : page.image;
