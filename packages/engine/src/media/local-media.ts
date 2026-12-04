import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { type FileHandle, open, stat } from 'node:fs/promises';
import { attachmentLimitBytes, type BlobRef } from '@repo/contracts';
import type { Database } from '@repo/db';
import { session } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import {
  type BlobUploadDeps,
  imageSniffBytes,
  saveMetadata,
  sniffImageMime,
} from '../blob';
import {
  BlobTooLarge,
  type OutputBlob,
  writeBlobFile,
  writeBlobStream,
} from '../feed';
import {
  allowedRoots,
  isInside,
  realPathOf,
  requestedPath,
  temporaryFolders,
} from './allowed-roots';
import { type MediaKind, mediaKindOf } from './media-kinds';

type KnownKind = NonNullable<MediaKind>;

export type LocalMediaDeps = BlobUploadDeps & {
  database: Database;
  // The folders besides a Checkout that may be read; the operating system's temporary folders unless a test says otherwise.
  temporaryFolders?: readonly string[];
  // What a file may weigh, by its type; the Blob upload limits unless a test says otherwise.
  limitBytes?: (mime: string) => number;
};

// What reading a file the Agent named needs: the Session's Checkout from the database, and the same folders and limits as a copy.
export type LocalImageDeps = Pick<
  LocalMediaDeps,
  'database' | 'temporaryFolders' | 'limitBytes'
>;

// A link in the last step is not followed, and a pipe swapped in after the check does not wait for a writer.
const openFlags =
  constants.O_RDONLY |
  (constants.O_NOFOLLOW ?? 0) |
  (constants.O_NONBLOCK ?? 0);

const checkoutOf = (
  database: Database,
  sessionId: string,
): string | undefined =>
  database
    .select({ path: session.checkoutPath })
    .from(session)
    .where(eq(session.id, sessionId))
    .get()?.path;

/*
 * Copies a file an Agent named into the Blob store, so a Device that is not this computer can draw it.
 * Only a file inside the Session's Checkout or a temporary folder is read, by its real path, so a link that leaves them is refused.
 */
export async function copyLocalMedia(
  deps: LocalMediaDeps,
  input: { sessionId: string; path: string },
): Promise<BlobRef | null> {
  const requested = requestedPath(input.path);
  const kind = requested && mediaKindOf(requested);

  if (!requested || !kind) return null;

  const real = await readablePath(deps, input.sessionId, requested);

  return real ? storeMedia(deps, real, kind) : null;
}

// The caller has already checked that a settled Agent message posts this exact image.
export async function copyPostedImage(
  deps: LocalMediaDeps,
  path: string,
): Promise<BlobRef | null> {
  const real = await realPathOf(path);

  if (!real || !(await stat(real)).isFile()) return null;

  const image = await withCheckedFile(real, (file) => readImage(deps, file));

  return image ? storeImageBlob(deps, image) : null;
}

/*
 * Reads an image file an Agent named, under the rules `copyLocalMedia` follows, so a Feed row can store it as a Blob with itself.
 * A file that is not an image by its name and its bytes, or weighs more than an image may, reads as nothing.
 */
export async function readLocalImage(
  deps: LocalImageDeps,
  input: { sessionId: string; path: string },
): Promise<OutputBlob | null> {
  const requested = requestedPath(input.path);

  if (!requested || mediaKindOf(requested)?.type !== 'image') return null;

  const real = await readablePath(deps, input.sessionId, requested);

  return real ? withCheckedFile(real, (file) => readImage(deps, file)) : null;
}

const imageLimit = (
  deps: Pick<LocalImageDeps, 'limitBytes'>,
  mime: string,
): number => (deps.limitBytes ?? attachmentLimitBytes)(mime);

async function readImage(
  deps: LocalImageDeps,
  file: FileHandle,
): Promise<OutputBlob | null> {
  const mime = await confirmedMime(file, { type: 'image' });

  if (!mime) return null;
  const opened = await file.stat();

  if (!opened.isFile() || opened.size > imageLimit(deps, mime)) return null;

  const chunks: Buffer[] = [];

  for await (const bytes of file.createReadStream({
    start: 0,
    end: opened.size,
    autoClose: false,
  }))
    chunks.push(bytes);

  const bytes = Buffer.concat(chunks);

  // A file that changed size while being read is not a stable image.
  return bytes.length === opened.size ? imageBlob(deps, bytes) : null;
}

/*
 * The bytes as an image Blob, when they start as an image does and weigh no more than one may; read from somewhere other than
 * a file on disk, such as a commit.
 */
export function imageBlob(
  deps: Pick<LocalImageDeps, 'limitBytes'>,
  data: Buffer,
): OutputBlob | null {
  const mime = sniffImageMime(data.subarray(0, imageSniffBytes));

  if (!mime || data.length > imageLimit(deps, mime)) return null;

  const blobId = createHash('sha256').update(data).digest('hex');

  return { blob: { blobId, mime, bytes: data.length }, data };
}

export async function storeImageBlob(
  deps: BlobUploadDeps,
  { blob, data }: OutputBlob,
): Promise<BlobRef> {
  await writeBlobFile(deps.blobsFolder, blob.blobId, data);

  return saveMetadata(deps.databaseWriter, {
    id: blob.blobId,
    mime: blob.mime,
    bytes: blob.bytes,
  });
}

async function readablePath(
  deps: LocalImageDeps,
  sessionId: string,
  requested: string,
): Promise<string | undefined> {
  const checkout = checkoutOf(deps.database, sessionId);

  // A Session the Server does not know has no Checkout to trust, and no business reading anything.
  if (checkout === undefined) return undefined;

  const real = await realPathOf(requested);

  // Opening a pipe or a device would wait for a writer, so only a regular file is opened.
  if (!real || !(await stat(real)).isFile()) return undefined;

  const roots = await allowedRoots(
    checkout,
    deps.temporaryFolders ?? temporaryFolders(),
  );

  return roots.some((root) => isInside(root, real)) ? real : undefined;
}

const storeMedia = (
  deps: LocalMediaDeps,
  path: string,
  kind: KnownKind,
): Promise<BlobRef | null> =>
  withCheckedFile(path, (file) => storeOpened(deps, file, kind));

// A file swapped after the check is not read.
async function withCheckedFile<Result>(
  path: string,
  onFile: (file: FileHandle) => Promise<Result | null>,
): Promise<Result | null> {
  const file = await open(path, openFlags);

  try {
    if (!(await stillThere(file, path))) return null;

    return await onFile(file);
  } finally {
    await file.close();
  }
}

/*
 * The opened file is the one that was checked: its path still resolves to itself, and names the same file as the handle.
 * A folder on the way swapped for a link between the check and the open is refused.
 */
async function stillThere(file: FileHandle, path: string): Promise<boolean> {
  const [opened, named, real] = await Promise.all([
    file.stat(),
    stat(path).catch(() => null),
    realPathOf(path),
  ]);

  return real === path && opened.dev === named?.dev && opened.ino === named.ino;
}

async function storeOpened(
  deps: LocalMediaDeps,
  file: FileHandle,
  kind: KnownKind,
): Promise<BlobRef | null> {
  const mime = await confirmedMime(file, kind);

  if (!mime || !(await file.stat()).isFile()) return null;
  const limit = (deps.limitBytes ?? attachmentLimitBytes)(mime);

  const stored = await copyWithin(deps, file, limit);

  if (!stored) return null;

  return saveMetadata(deps.databaseWriter, {
    id: stored.blobId,
    mime,
    bytes: stored.bytes,
  });
}

// One pass over the same open file, so the bytes that are hashed are the bytes that are stored.
async function copyWithin(
  deps: LocalMediaDeps,
  file: FileHandle,
  limit: number,
): Promise<{ blobId: string; bytes: number } | undefined> {
  try {
    return await writeBlobStream(
      deps.blobsFolder,
      file.createReadStream({ start: 0, autoClose: false }),
      limit,
    );
  } catch (error) {
    if (error instanceof BlobTooLarge) return undefined;

    throw error;
  }
}

// A video's type follows its name; an image must also start with the bytes of an image, so a renamed file is not served as one.
async function confirmedMime(
  file: FileHandle,
  kind: KnownKind,
): Promise<string | undefined> {
  if (kind.type === 'video') return kind.mime;
  const head = Buffer.alloc(imageSniffBytes);
  const { bytesRead } = await file.read(head, 0, imageSniffBytes, 0);

  return sniffImageMime(head.subarray(0, bytesRead));
}
