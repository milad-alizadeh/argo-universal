import { join } from 'node:path';
import type { BlobRef } from '@repo/contracts';
import type { Database } from '@repo/db';
import { type BlobUploadDeps, storedBlobMime, uploadBlob } from '../blob';
import { extractPoster, type PosterSources } from './poster';

export type VideoPosterDeps = BlobUploadDeps & {
  database: Database;
  log: (message: string) => void;
  poster?: Pick<PosterSources, 'run' | 'platform'>;
};

async function makePoster(
  deps: VideoPosterDeps,
  blobId: string,
  report: PosterSources['report'],
): Promise<BlobRef | null> {
  const mime = storedBlobMime(deps.database, blobId);

  if (!mime?.startsWith('video/')) return null;

  try {
    const frame = await extractPoster(
      { path: join(deps.blobsFolder, blobId), mime },
      { ...deps.poster, report },
    );

    if (!frame) return null;

    return await uploadBlob(
      deps,
      new File([new Uint8Array(frame.bytes)], 'poster', { type: frame.mime }),
    );
  } catch (error) {
    report('poster', String(error));

    return null;
  }
}

/*
 * A stored video's poster frame, made once and kept while the Server runs, so drawing the card again makes nothing.
 * Two Devices asking at once share one run. An unused Blob is removed a day after it was stored, so a poster that is gone is made again.
 */
export function createVideoPoster(
  deps: VideoPosterDeps,
): (blobId: string) => Promise<BlobRef | null> {
  const made = new Map<string, Promise<BlobRef | null>>();
  const told = new Set<string>();

  // A missing tool fails for every video, so each is named once.
  const report: PosterSources['report'] = (tool, reason) => {
    if (told.has(tool)) return;
    told.add(tool);
    deps.log(`Video poster: ${tool} failed: ${reason}`);
  };

  const stillStored = (poster: BlobRef | null): boolean =>
    poster === null ||
    storedBlobMime(deps.database, poster.blobId) !== undefined;

  // Each ask waits on the one before it for the same video, so asks that overlap share one run.
  return (blobId) => {
    const earlier = made.get(blobId);

    const next = earlier
      ? earlier.then((poster) =>
          stillStored(poster) ? poster : makePoster(deps, blobId, report),
        )
      : makePoster(deps, blobId, report);

    made.set(blobId, next);

    return next;
  };
}
