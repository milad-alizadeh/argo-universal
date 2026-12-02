import { extname } from 'node:path';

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

const videoMimeByExtension: ReadonlyMap<string, string> = new Map([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/x-m4v'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
]);

export type MediaKind =
  | { type: 'image' }
  | { type: 'video'; mime: string }
  | undefined;

// What a file's name says it is; an image is confirmed by its bytes afterwards, since a name is only a claim.
export function mediaKindOf(path: string): MediaKind {
  const extension = extname(path).toLowerCase();
  const video = videoMimeByExtension.get(extension);

  if (video) return { type: 'video', mime: video };

  return imageExtensions.has(extension) ? { type: 'image' } : undefined;
}

// QuickLook decides how to draw a file by its extension, and a Blob has none.
export const extensionOfVideoMime = (mime: string): string | undefined =>
  [...videoMimeByExtension].find(([, known]) => known === mime)?.[0];
