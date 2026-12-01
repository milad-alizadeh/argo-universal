import type { FileHandle } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { assetRange, type AssetRange } from './asset-range';

const partialContent = 206;

const rangeNotSatisfiable = 416;

const ok = 200;

// An open file that answers byte ranges, whether it is a Plugin's asset or a Blob; its ETag is the quoted content hash.
export type RangedFile = {
  file: FileHandle;
  bytes: number;
  etag: string;
};

type RangeTransfer = {
  status: number;
  headers: Record<string, string | number>;
};

// Answers HEAD, a whole file, one `Range`, or 416. The caller sets the headers that describe the content, and closes the file.
export async function transferRanged(
  ranged: RangedFile,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (request.method === 'HEAD') return endHead(ranged, response);
  const range = requestedRange(ranged, request);

  if (range === 'unsatisfiable') return endUnsatisfiable(ranged, response);

  await streamRange(ranged, range, response);
}

function endHead(ranged: RangedFile, response: ServerResponse): void {
  response.writeHead(ok, { 'content-length': ranged.bytes });
  response.end();
}

// An `If-Range` that no longer names this file means the client's partial copy is stale, so it gets the whole file.
function requestedRange(
  ranged: RangedFile,
  request: IncomingMessage,
): ReturnType<typeof assetRange> {
  const ifRange = request.headers['if-range'];

  if (ifRange && ifRange !== ranged.etag) return null;

  return assetRange(request.headers.range, ranged.bytes);
}

function rangeHeaders(
  ranged: RangedFile,
  range: AssetRange | null,
): RangeTransfer {
  if (!range)
    return { status: ok, headers: { 'content-length': ranged.bytes } };

  return {
    status: partialContent,
    headers: {
      'content-length': range.end - range.start + 1,
      'content-range': `bytes ${range.start}-${range.end}/${ranged.bytes}`,
    },
  };
}

async function streamRange(
  ranged: RangedFile,
  range: AssetRange | null,
  response: ServerResponse,
): Promise<void> {
  const { status, headers } = rangeHeaders(ranged, range);
  response.writeHead(status, headers);
  await pipeline(
    ranged.file.createReadStream({ ...range, autoClose: false }),
    response,
  ).catch((error: NodeJS.ErrnoException): void => {
    // A client that closes the socket before the end, such as a player that seeks away, is no Engine error.
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error;
  });
}

function endUnsatisfiable(ranged: RangedFile, response: ServerResponse): void {
  response.writeHead(rangeNotSatisfiable, {
    'content-range': `bytes */${ranged.bytes}`,
  });
  response.end();
}
