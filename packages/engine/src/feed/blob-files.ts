import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    (): boolean => true,
    (error: NodeJS.ErrnoException): boolean => {
      if (error.code === 'ENOENT') return false;
      throw error;
    },
  );

// Writes a content-addressed Blob file once; a partial file never takes its name.
export async function writeBlobFile(
  blobsFolder: string,
  blobId: string,
  bytes: Uint8Array,
): Promise<void> {
  const path = join(blobsFolder, blobId);

  if (await exists(path)) return;
  await mkdir(blobsFolder, { recursive: true });
  const partial = `${path}.${randomUUID()}.partial`;
  await writeFile(partial, bytes);
  await rename(partial, path);
}

export class BlobTooLarge extends Error {
  public constructor(limit: number) {
    super(`A file is at most ${limit} bytes`);
  }
}

// Counts and hashes what passes through, so a file is stored in one pass with memory bounded by a chunk.
type Measurement = {
  stream: Transform;
  result: () => { blobId: string; bytes: number };
};

function measure(limit: number): Measurement {
  const hash = createHash('sha256');
  let bytes = 0;

  const stream = new Transform({
    transform(chunk: Buffer, _encoding, done): void {
      bytes += chunk.length;

      if (bytes > limit) return done(new BlobTooLarge(limit));
      hash.update(chunk);
      done(null, chunk);
    },
  });

  return { stream, result: () => ({ blobId: hash.digest('hex'), bytes }) };
}

/*
 * Stores a stream as a content-addressed Blob file without holding it in memory; the id is known only when the stream ends, so it is written under a partial name first.
 * A stream longer than `limit` fails with `BlobTooLarge` and leaves nothing behind.
 */
export async function writeBlobStream(
  blobsFolder: string,
  source: Readable,
  limit: number,
): Promise<{ blobId: string; bytes: number }> {
  await mkdir(blobsFolder, { recursive: true });
  const partial = join(blobsFolder, `${randomUUID()}.partial`);
  const measured = measure(limit);

  try {
    await pipeline(source, measured.stream, createWriteStream(partial));
    const stored = measured.result();
    await keepOnce(blobsFolder, stored.blobId, partial);

    return stored;
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

async function keepOnce(
  blobsFolder: string,
  blobId: string,
  partial: string,
): Promise<void> {
  const path = join(blobsFolder, blobId);

  if (await exists(path)) {
    await rm(partial);

    return;
  }

  await rename(partial, path);
}
