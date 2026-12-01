import type { FileHandle } from 'node:fs/promises';
import { open } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Database } from '@repo/db';
import { z } from 'zod';
import { storedBlobMime } from '../blob';
import { answerError, httpStatus } from './http-response';
import { transferRanged } from './ranged-transfer';
import type { RequestGuard } from './request-guard';

// A blob id is the sha256 of its content, so it cannot name a path outside the blobs folder.
const BlobId = z.string().regex(/^[0-9a-f]{64}$/);

// What a file with no stored type is served as.
const unknownMime = 'application/octet-stream';

type BlobSources = {
  guard: RequestGuard;
  blobsFolder: string;
  database: Database;
};

const openBlob = (path: string): Promise<void | FileHandle> =>
  open(path).catch((error: NodeJS.ErrnoException): void => {
    if (error.code === 'ENOENT') return;
    throw error;
  });

// Answers GET and HEAD, with byte ranges so a player can seek without reading the whole file.
export async function streamBlob(
  options: BlobSources,
  id: string,
  { request, response }: { request: IncomingMessage; response: ServerResponse },
): Promise<void> {
  const blobId = BlobId.safeParse(id);

  if (!blobId.success) {
    options.guard.report('blob id', id);

    return answerError(response, httpStatus.notFound, 'Not found');
  }

  const file = await openBlob(join(options.blobsFolder, blobId.data));

  if (!file) return answerError(response, httpStatus.notFound, 'Not found');
  const mime = storedBlobMime(options.database, blobId.data) ?? unknownMime;
  await streamOpenedBlob(
    file,
    { id: blobId.data, mime },
    { request, response },
  );
}

async function streamOpenedBlob(
  file: FileHandle,
  blob: { id: string; mime: string },
  { request, response }: { request: IncomingMessage; response: ServerResponse },
): Promise<void> {
  try {
    const stats = await file.stat();

    if (!stats.isFile())
      return answerError(response, httpStatus.notFound, 'Not found');

    setBlobHeaders(response, blob);
    await transferRanged(
      { file, bytes: stats.size, etag: `"${blob.id}"` },
      request,
      response,
    );
  } finally {
    await file.close();
  }
}

/*
 * The id is the SHA-256 of the content, so the answer never changes and a client may keep it for good.
 * The stored type is the one an upload declared, so the browser may not sniff another and nothing in the file may run.
 */
function setBlobHeaders(
  response: ServerResponse,
  blob: { id: string; mime: string },
): void {
  response.setHeader('content-type', blob.mime);
  response.setHeader('accept-ranges', 'bytes');
  response.setHeader('etag', `"${blob.id}"`);
  response.setHeader('cache-control', 'private, max-age=31536000, immutable');
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('content-security-policy', "default-src 'none'; sandbox");
}
