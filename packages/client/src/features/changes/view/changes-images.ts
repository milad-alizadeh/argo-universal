import { createContext, use } from 'react';
import type { ChangesComparison } from './changes-comparison';

// The image formats the Server reads from a Change, by the file's name; its bytes decide in the end.
const imageExtensions: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'heic',
  'heif',
  'ico',
  'bmp',
  'svg',
]);

const extensionOf = (path: string): string =>
  path.slice(path.lastIndexOf('.') + 1).toLowerCase();

export const isImagePath = (path: string): boolean =>
  path.includes('.') && imageExtensions.has(extensionOf(path));

// An SVG is text, so Git also has its lines to show.
export const isSvgPath = (path: string): boolean => extensionOf(path) === 'svg';

// One side of a changed image, ready to draw.
export interface ImageSide {
  uri: string;
  bytes: number;
}

/*
 * A changed image's two sides: the old from the comparison, the new from the Checkout. A side is null when the file has
 * none, or the Server would not read it (too large, or not an image).
 */
export interface FileImages {
  old: ImageSide | null;
  new: ImageSide | null;
}

/*
 * How the Changes list reads a changed image, asked by the row that draws it: undefined while it loads, null when it
 * cannot. A story supplies its own.
 */
export interface ChangesImages {
  useFileImages: (path: string) => FileImages | null | undefined;
}

export const noChangesImages: ChangesImages = { useFileImages: () => null };

export const ChangesImagesContext =
  createContext<ChangesImages>(noChangesImages);

export const useChangesImages = (): ChangesImages => use(ChangesImagesContext);

export const newSideLabel = 'Checkout';

// The old side is named for what the Checkout is compared with (owner, #2840).
export function oldSideLabel(
  comparison: ChangesComparison,
  mainBranch: string | undefined,
): string {
  if (comparison.kind === 'uncommitted') return 'Last commit';

  if (comparison.kind === 'branch') return comparison.branch;

  return mainBranch ?? 'main';
}

const bytesPerKilobyte = 1000;

const units = ['B', 'KB', 'MB'] as const;

// A file's size as Finder writes it: whole bytes, then kilobytes and megabytes to one place.
export function fileSizeLabel(bytes: number): string {
  let size = bytes;
  let unit = 0;

  while (size >= bytesPerKilobyte && unit < units.length - 1) {
    size /= bytesPerKilobyte;
    unit += 1;
  }

  const shown = unit === 0 ? String(size) : size.toFixed(1).replace(/\.0$/, '');

  return `${shown} ${units[unit]}`;
}

export interface PixelSize {
  width: number;
  height: number;
}

// The line under an image: its pixel size once it has drawn, then its file size. An SVG's size is its own units, not pixels.
export function imageCaption(
  size: PixelSize | undefined,
  bytes: number,
  svg: boolean,
): string {
  const weight = fileSizeLabel(bytes);

  if (!size) return weight;

  const pixels = `${size.width} × ${size.height}${svg ? '' : ' px'}`;

  return `${pixels} · ${weight}`;
}
