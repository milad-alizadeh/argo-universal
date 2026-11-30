import { z } from 'zod';
import { BlobRef } from '../feed/content-block';

const bytesPerMebibyte = 1_048_576;

export const maxBlobUploadMebibytes = 20;

export const maxBlobUploadBytes = maxBlobUploadMebibytes * bytesPerMebibyte;

export const maxVideoAttachmentMebibytes = maxBlobUploadMebibytes;

export const isVideoAttachment = (mimeType: string): boolean =>
  mimeType.startsWith('video/');

export const attachmentLimitMebibytes = (mimeType: string): number =>
  isVideoAttachment(mimeType)
    ? maxVideoAttachmentMebibytes
    : maxBlobUploadMebibytes;

export const attachmentLimitBytes = (mimeType: string): number =>
  attachmentLimitMebibytes(mimeType) * bytesPerMebibyte;

export function attachmentMime(mimeType: string, name: string): string {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;

  const dot = name.lastIndexOf('.');
  const extension = dot < 0 ? '' : name.slice(dot).toLowerCase();

  if (extension === '.mov') return 'video/quicktime';

  if (extension === '.mp4') return 'video/mp4';

  return mimeType;
}

// The image formats an Agent reads as pictures; the Server recognises these from their bytes, and any other file goes as a file.
const promptImageMimeTypes: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

export const isPromptImage = (mimeType: string): boolean =>
  promptImageMimeTypes.has(mimeType);

// One file in the `file` field; tRPC parses multipart input over HTTP.
export const BlobUploadInput = z
  .custom<FormData>(
    (value): boolean =>
      typeof FormData !== 'undefined' && value instanceof FormData,
  )
  .transform((form, context): Blob => {
    const file = form.get('file');

    if ([...form].length === 1 && file instanceof Blob) return file;
    context.addIssue({
      code: 'custom',
      message: 'Expected FormData with one file in the file field',
    });

    return z.NEVER;
  });

export type BlobUploadInput = z.input<typeof BlobUploadInput>;

export const BlobUploadOutput = BlobRef;

export type BlobUploadOutput = z.infer<typeof BlobUploadOutput>;
