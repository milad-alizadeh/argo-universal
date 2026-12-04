import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from '../git';
import { untrackedFile, type CheckoutFile } from './parse';

const attributeBatchSize = 32;

const untrackedBatchSize = 8;

const gitBinarySample = 8000;

const maxInlineBytes = 65_536;

const defaultBigFileThreshold = 536_870_912;

const attributeFields = 3;

// `git diff --no-index` exits 1 when the files differ, with the diff on stdout.
async function diffNoIndex(checkout: string, args: string[]): Promise<string> {
  try {
    return await git(checkout, ['diff', '--no-index', ...args]);
  } catch (error) {
    if (isDiffResult(error)) return String(error.stdout);
    throw error;
  }
}

function isDiffResult(
  error: unknown,
): error is Error & { code: number; stdout: unknown } {
  return error instanceof Error && diffError(error) && 'stdout' in error;
}

function diffError(error: Error): boolean {
  return 'code' in error && error.code === 1;
}

async function untrackedChange(
  checkout: string,
  path: string,
): Promise<CheckoutFile> {
  const stat = await diffNoIndex(checkout, [
    '--numstat',
    '-z',
    '--',
    '/dev/null',
    path,
  ]);

  return untrackedFile(path, stat);
}

// Attributes can change Git’s input bytes as well as its diff driver.
async function attributedPaths(
  checkout: string,
  paths: string[],
): Promise<Set<string>> {
  const result = await git(checkout, [
    'check-attr',
    '-z',
    '--all',
    '--',
    ...paths,
  ]);

  const fields = result.split('\0');

  if (fields.at(-1) !== '' || (fields.length - 1) % attributeFields !== 0) {
    return new Set(paths);
  }

  const attributed = new Set<string>();

  for (let index = 0; index + 2 < fields.length; index += attributeFields) {
    const path = fields[index];

    if (path) attributed.add(path);
  }

  return attributed;
}

function plainCounts(path: string, bytes: Buffer): CheckoutFile {
  if (bytes.subarray(0, gitBinarySample).includes(0)) {
    return { operation: 'add', path, additions: null, deletions: null };
  }

  let additions = bytes.length > 0 && bytes.at(-1) !== 10 ? 1 : 0;

  for (const byte of bytes) {
    if (byte === 10) additions += 1;
  }

  return { operation: 'add', path, additions, deletions: 0 };
}

// A plain new file has no old lines. Leave symlinks, large files and paths that moved during the read to Git.
async function readPlainFile(
  checkout: string,
  path: string,
  maxBytes: number,
): Promise<CheckoutFile | undefined> {
  const filename = join(checkout, path);

  try {
    await using file = await open(
      filename,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );

    const metadata = await file.stat();

    if (!metadata.isFile() || metadata.size > maxBytes) return undefined;

    const bytes = Buffer.alloc(metadata.size + 1);
    const { bytesRead } = await file.read(bytes);

    return bytesRead === metadata.size
      ? plainCounts(path, bytes.subarray(0, bytesRead))
      : undefined;
  } catch {
    return undefined;
  }
}

// Git accepts thresholds outside the signed range returned by config --type=int.
async function plainFileLimit(checkout: string): Promise<number | undefined> {
  try {
    const threshold = Number(
      await git(checkout, [
        'config',
        '--type=int',
        `--default=${defaultBigFileThreshold}`,
        '--get',
        'core.bigFileThreshold',
      ]),
    );

    return Number.isSafeInteger(threshold)
      ? Math.min(threshold, maxInlineBytes)
      : undefined;
  } catch {
    return undefined;
  }
}

// Count simple additions in batches of filesystem reads. Git still decides the counts for attributed and special files.
export async function untrackedChanges(
  checkout: string,
  paths: string[],
): Promise<CheckoutFile[]> {
  if (paths.length === 0) return [];

  const maxBytes = await plainFileLimit(checkout);
  const files: CheckoutFile[] = [];

  for (let start = 0; start < paths.length; start += attributeBatchSize) {
    const batch = paths.slice(start, start + attributeBatchSize);

    const attributed =
      maxBytes === undefined
        ? new Set(batch)
        : await attributedPaths(checkout, batch);

    for (let offset = 0; offset < batch.length; offset += untrackedBatchSize) {
      const results = await Promise.all(
        batch.slice(offset, offset + untrackedBatchSize).map(async (path) => {
          const plain =
            maxBytes === undefined || attributed.has(path)
              ? undefined
              : await readPlainFile(checkout, path, maxBytes);

          return plain ?? untrackedChange(checkout, path);
        }),
      );

      files.push(...results);
    }
  }

  return files;
}

export async function untrackedDiff(
  checkout: string,
  path: string,
): Promise<{ file: CheckoutFile; patch: string }> {
  const [file, patch] = await Promise.all([
    untrackedChange(checkout, path),
    diffNoIndex(checkout, ['--', '/dev/null', path]),
  ]);

  return { file, patch };
}
