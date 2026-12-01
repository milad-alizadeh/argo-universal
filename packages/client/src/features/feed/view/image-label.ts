import type { BlobRef, ImageContent } from '@repo/contracts';

// What a label reads of an image: an attached one, or one on the web the Device loaded itself.
export type LabelledImage = Pick<ImageContent, 'name' | '_meta'> & {
  blob: Pick<BlobRef, 'width' | 'height'>;
};

const isPasted = (image: LabelledImage): boolean =>
  image._meta?.argo?.source === 'pasted';

function sizeLabel({
  width,
  height,
}: LabelledImage['blob']): string | undefined {
  if (!width || !height) return undefined;

  return `${width}×${height}`;
}

// What names an image in the Feed: its filename, else that it was pasted, else its size.
export const imageLabel = (image: LabelledImage): string | undefined =>
  image.name ?? (isPasted(image) ? 'Pasted' : sizeLabel(image.blob));
