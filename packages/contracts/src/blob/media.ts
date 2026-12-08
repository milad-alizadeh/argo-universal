import { z } from 'zod';
import { BlobRef } from '../feed/content-block';
import { FeedRowInput } from '../feed/row';
import { SessionComparison } from '../sessions/changes';

// The type a file is served as when nothing names its own.
export const unknownMime = 'application/octet-stream';

const videoMimeByExtension: ReadonlyMap<string, string> = new Map([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/x-m4v'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
]);

export const videoMimeOfExtension = (extension: string): string | undefined =>
  videoMimeByExtension.get(extension);

// Quick Look and AVFoundation use the suffix to recognise local videos.
export const extensionOfVideoMime = (mime: string): string | undefined =>
  [...videoMimeByExtension].find(([, known]) => known === mime)?.[0];

/*
 * A file an Agent named by its path on the Server Device, such as a screen recording it made. The Server copies it into the
 * Blob store when it may be read (the Session's Checkout, or a temporary folder), so every App draws it by its Blob the way it
 * draws an Attachment, and a paired phone never needs a path on another Device (#2792, #2794).
 */
export const LocalMediaInput = z.strictObject({
  sessionId: z.string().min(1),
  // An absolute path or a `file://` URI on the Server Device.
  path: z.string().min(1),
});

export type LocalMediaInput = z.infer<typeof LocalMediaInput>;

// The stored copy, or null when the path is outside the readable folders, missing, too large, or not an image or a video.
export const LocalMedia = z.strictObject({ blob: BlobRef }).nullable();

export type LocalMedia = z.infer<typeof LocalMedia>;

export const MessageImageInput = FeedRowInput.extend({
  href: z.string().min(1),
});

export type MessageImageInput = z.infer<typeof MessageImageInput>;

export const VideoPosterInput = z.strictObject({
  blobId: BlobRef.shape.blobId,
});

export type VideoPosterInput = z.infer<typeof VideoPosterInput>;

// A stored video's poster frame, or null when the Server could not make one, and the card then draws the video's name alone.
export const VideoPoster = BlobRef.nullable();

export type VideoPoster = z.infer<typeof VideoPoster>;

export const DiffImagesInput = z.strictObject({
  sessionId: z.string().min(1),
  // The changed file's path in the Checkout, as `session.changes` names it.
  path: z.string().min(1),
  comparison: SessionComparison.optional(),
});

export type DiffImagesInput = z.infer<typeof DiffImagesInput>;

/*
 * A changed image's two sides as Blobs: the old from the comparison commit, the new from the Checkout. A side is null when the
 * file has none (a new or deleted file), or when it is too large or its bytes are not an image the Server recognises.
 */
export const DiffImages = z.strictObject({
  old: BlobRef.nullable(),
  new: BlobRef.nullable(),
});

export type DiffImages = z.infer<typeof DiffImages>;
