import type { BlobRef } from '@repo/contracts';
import type { Database } from '@repo/db';
import { blob } from '@repo/db/schema';
import { eq, sql } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../storage';

type BlobMetadata = Pick<typeof blob.$inferInsert, 'id' | 'mime' | 'bytes'>;

// Records an uploaded Blob; uploading it again renews its age for cleanup.
export class BlobMetadataUpsertJob implements WriterJob {
  public stored: BlobRef | undefined;

  public constructor(private readonly metadata: { blob: BlobMetadata }) {}

  public describe(): string {
    return `upsert Blob metadata ${this.metadata.blob.id}`;
  }

  public commit(transaction: StorageTransaction): void {
    this.stored = transaction
      .insert(blob)
      .values(this.metadata.blob)
      .onConflictDoUpdate({
        target: blob.id,
        set: { createdAt: sql`excluded.created_at` },
      })
      .returning({ blobId: blob.id, mime: blob.mime, bytes: blob.bytes })
      .get();
  }
}

export const storedBlobIds = (database: Database): Set<string> =>
  new Set(
    database
      .select({ id: blob.id })
      .from(blob)
      .all()
      .map(({ id }): string => id),
  );

// The type a Blob was stored with, or nothing for an id the database does not know.
export const storedBlobMime = (
  database: Database,
  blobId: string,
): string | undefined =>
  database
    .select({ mime: blob.mime })
    .from(blob)
    .where(eq(blob.id, blobId))
    .get()?.mime;
