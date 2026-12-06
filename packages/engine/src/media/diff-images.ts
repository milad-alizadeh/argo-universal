import { join } from 'node:path';
import {
  attachmentLimitBytes,
  type BlobRef,
  type DiffImages,
  type DiffImagesInput,
} from '@repo/contracts';
import { session } from '@repo/db/schema';
import {
  followsBaseBranch,
  type ChangesSelection,
  type CommittedFile,
  readCommittedFile,
  readFileVersions,
} from '@repo/git';
import { eq } from 'drizzle-orm';
import { type BlobUploadDeps, saveMetadata } from '../blob';
import { type OutputBlob, writeBlobFile } from '../feed';
import { readProjectPath } from '../projects';
import type { ReadBaseBranch } from '../sessions';
import { imageBlob, type LocalImageDeps, readLocalImage } from './local-media';
import { mediaKindOf } from './media-kinds';

// `baseBranch` keeps the images on the same comparison as the Changes list they are drawn in.
export type DiffImagesDeps = BlobUploadDeps &
  LocalImageDeps & { baseBranch?: ReadBaseBranch };

const noImages: DiffImages = { old: null, new: null };

const isImagePath = (path: string): boolean =>
  mediaKindOf(path)?.type === 'image';

// The most any image may weigh, so a larger committed file is not read at all; its own type's limit is checked after.
const largestImage = (deps: DiffImagesDeps): number =>
  (deps.limitBytes ?? attachmentLimitBytes)('image/*');

async function readOldImage(
  deps: DiffImagesDeps,
  checkout: string,
  committed: CommittedFile,
): Promise<OutputBlob | null> {
  if (!isImagePath(committed.path)) return null;
  const data = await readCommittedFile(checkout, committed, largestImage(deps));

  return data && imageBlob(deps, data);
}

async function storeBlob(
  deps: DiffImagesDeps,
  image: OutputBlob | null,
): Promise<BlobRef | null> {
  if (!image) return null;
  await writeBlobFile(deps.blobsFolder, image.blob.blobId, image.data);

  return saveMetadata(deps.databaseWriter, {
    id: image.blob.blobId,
    mime: image.blob.mime,
    bytes: image.blob.bytes,
  });
}

/*
 * Reads a changed image's old side from the comparison commit and its new side from the Checkout, and stores each as a Blob
 * a Device can draw. The new side is read as an Agent's linked image is, so only a file inside the Session's Checkout is read.
 */
export async function readDiffImages(
  deps: DiffImagesDeps,
  input: { sessionId: string; selection: ChangesSelection & { path: string } },
): Promise<DiffImages> {
  const { selection, sessionId } = input;

  if (!isImagePath(selection.path)) return noImages;
  const versions = await readFileVersions(selection);

  if (!versions) return noImages;
  const { old, current } = versions;

  const [oldImage, newImage] = await Promise.all([
    old ? readOldImage(deps, selection.checkout, old) : null,
    current
      ? readLocalImage(deps, {
          sessionId,
          path: join(selection.checkout, current),
        })
      : null,
  ]);

  const [oldBlob, newBlob] = await Promise.all([
    storeBlob(deps, oldImage),
    storeBlob(deps, newImage),
  ]);

  return { old: oldBlob, new: newBlob };
}

// The selection a Session's Changes list reads: its Checkout, against the comparison asked for, or its default comparison.
async function sessionSelection(
  deps: DiffImagesDeps,
  input: DiffImagesInput,
): Promise<(ChangesSelection & { path: string }) | undefined> {
  const row = deps.database
    .select({ projectId: session.projectId, checkout: session.checkoutPath })
    .from(session)
    .where(eq(session.id, input.sessionId))
    .get();

  if (!row) return undefined;

  // Only the default comparison asks for the base branch, as the Changes list does.
  const baseBranch =
    followsBaseBranch(input.comparison) &&
    (await deps.baseBranch?.({
      sessionId: input.sessionId,
      projectId: row.projectId,
    }));

  return {
    checkout: row.checkout,
    projectCheckout: readProjectPath(deps.database, row.projectId),
    comparison: input.comparison,
    path: input.path,
    ...(baseBranch && { baseBranch }),
  };
}

// The images of a changed file in a Session's Checkout; none for a Session the Server does not know.
export async function readSessionDiffImages(
  deps: DiffImagesDeps,
  input: DiffImagesInput,
): Promise<DiffImages> {
  const selection = await sessionSelection(deps, input);

  return selection
    ? readDiffImages(deps, { sessionId: input.sessionId, selection })
    : noImages;
}
