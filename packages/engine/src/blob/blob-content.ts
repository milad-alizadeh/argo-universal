import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { attachmentLimitBytes, BlobRef } from '@repo/contracts';
import type { Database } from '@repo/db';
import { blob } from '@repo/db/schema';
import { eq } from 'drizzle-orm';

export type BlobStorage = { database: Database; blobsFolder: string };

const readStoredBlob = (database: Database, reference: BlobRef): BlobRef => {
  const stored = database
    .select({ blobId: blob.id, mime: blob.mime, bytes: blob.bytes })
    .from(blob)
    .where(eq(blob.id, reference.blobId))
    .get();

  if (!stored) throw new Error('The attached Blob is unavailable');
  const accepted = BlobRef.parse(stored);

  if (!sameBlobMetadata(accepted, reference))
    throw new Error('The attached Blob metadata does not match storage');

  return accepted;
};

const sameBlobMetadata = (stored: BlobRef, reference: BlobRef): boolean =>
  stored.mime === reference.mime && stored.bytes === reference.bytes;

const requireStoredBlobIdentityAndSize = (reference: BlobRef): void => {
  if (!/^[a-f0-9]{64}$/.test(reference.blobId))
    throw new Error('The attached Blob identity is invalid');

  if (reference.bytes > attachmentLimitBytes(reference.mime))
    throw new Error('The attached Blob exceeds the upload limit');
};

export const readBlobBytes = async (
  storage: BlobStorage,
  reference: BlobRef,
): Promise<Buffer> => {
  const stored = readStoredBlob(storage.database, reference);
  requireStoredBlobIdentityAndSize(stored);
  const bytes = await readFile(join(storage.blobsFolder, stored.blobId));

  if (
    bytes.length !== stored.bytes ||
    createHash('sha256').update(bytes).digest('hex') !== stored.blobId
  )
    throw new Error('The attached Blob contents do not match storage');

  return bytes;
};
