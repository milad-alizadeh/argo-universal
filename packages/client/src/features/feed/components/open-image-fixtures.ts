import type { BlobRef, ImageContent } from '@repo/contracts';
import { redSquareDataUrl } from '../../../lib/product/feed-message.mocks';
import type { ImagePages } from '../view/feed-images';
import { image } from '../view/image-read.mocks';
import { imageKeyAt } from '../view/keyed-image';
import type { OpenImageProps } from './open-image-props';

// Three squares of different colours, so a swipe shows which page is drawn.
const squares = new Map([
  ['red', redSquareDataUrl],
  [
    'green',
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR42mPQW+BMU8QwasGoBaMWjFowasGoBaMWjFowasGoBaMWDBULAHwTRD1g8AuVAAAAAElFTkSuQmCC',
  ],
  [
    'blue',
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR42mNQTX5NU8QwasGoBaMWjFowasGoBaMWjFowasGoBaMWDBULAMMtzEyPwvGEAAAAAElFTkSuQmCC',
  ],
]);

const squareUrl = (blob: BlobRef): string => squares.get(blob.blobId) ?? '';

const named = (blobId: string): ImageContent => ({
  ...image(blobId),
  name: `${blobId}.png`,
});

const pageImages = [...squares.keys()].map((blobId, index) => ({
  key: imageKeyAt('prompt', index),
  image: named(blobId),
}));

const opened: ImagePages = { images: pageImages, index: 1 };

// The middle of three Feed images, opened with one image on either side of it.
export const pages = {
  image: named('green'),
  uri: squareUrl(image('green').blob),
  pages: { ...opened, imageUrl: squareUrl },
} satisfies Omit<OpenImageProps, 'open' | 'onOpenChange' | 'pages'> & {
  pages: Omit<NonNullable<OpenImageProps['pages']>, 'onSwipe'>;
};
