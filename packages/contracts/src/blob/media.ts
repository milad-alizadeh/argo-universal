import { z } from 'zod';
import { BlobRef } from '../feed/content-block';

// The type a file is served as when nothing names its own.
export const unknownMime = 'application/octet-stream';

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

export const VideoFactsInput = z.strictObject({
  blobId: BlobRef.shape.blobId,
});

export type VideoFactsInput = z.infer<typeof VideoFactsInput>;

/*
 * What a video's card draws before anything plays: a poster frame and the video's length and shape.
 * Each is null when the Server could not read it, and the card then draws the video's name alone.
 */
export const VideoFacts = z.strictObject({
  poster: BlobRef.nullable(),
  durationSeconds: z.number().nonnegative().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

export type VideoFacts = z.infer<typeof VideoFacts>;
