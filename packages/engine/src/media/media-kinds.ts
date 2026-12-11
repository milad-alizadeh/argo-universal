import { extname } from 'node:path';
import { videoMimeOfExtension } from '@repo/contracts';

// The files an Agent's message or a Change may show: the image formats the Blob store recognises by their bytes, and the video containers a phone and a browser play.
const imageExtensions: ReadonlySet<string> = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.heic',
  '.heif',
  '.ico',
  '.bmp',
  '.svg',
]);

export type MediaKind =
  | { type: 'image' }
  | { type: 'video'; mime: string }
  | undefined;

// What a file's name says it is; an image is confirmed by its bytes afterwards, since a name is only a claim.
export function mediaKindOf(path: string): MediaKind {
  const extension = extname(path).toLowerCase();
  const video = videoMimeOfExtension(extension);

  if (video) return { type: 'video', mime: video };

  return imageExtensions.has(extension) ? { type: 'image' } : undefined;
}
