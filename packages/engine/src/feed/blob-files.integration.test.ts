import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { BlobTooLarge, writeBlobStream } from './blob-files';

let folder: string;

beforeEach((): void => {
  folder = join(mkdtempSync(join(tmpdir(), 'blob-files-')), 'blobs');
});

afterEach((): void => {
  rmSync(join(folder, '..'), { recursive: true, force: true });
});

const chunks = (...parts: string[]): Readable =>
  Readable.from(parts.map((part) => Buffer.from(part)));

it('stores a stream under the sha256 of its bytes', async (): Promise<void> => {
  const stored = await writeBlobStream(folder, chunks('hel', 'lo'), 100);
  const blobId = createHash('sha256').update('hello').digest('hex');

  expect(stored).toEqual({ blobId, bytes: 5 });
  expect(readFileSync(join(folder, blobId), 'utf8')).toBe('hello');
  expect(readdirSync(folder)).toEqual([blobId]);
});

it('stores the same bytes once', async (): Promise<void> => {
  await writeBlobStream(folder, chunks('same'), 100);
  await writeBlobStream(folder, chunks('same'), 100);

  expect(readdirSync(folder)).toHaveLength(1);
});

it('refuses a stream over the limit and leaves no partial file', async (): Promise<void> => {
  await expect(
    writeBlobStream(folder, chunks('abc', 'def'), 5),
  ).rejects.toBeInstanceOf(BlobTooLarge);
  expect(readdirSync(folder)).toEqual([]);
});
