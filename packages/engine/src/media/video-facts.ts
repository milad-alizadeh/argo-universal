import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { VideoFacts, type BlobRef } from '@repo/contracts';
import type { Database } from '@repo/db';
import { blob } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { type BlobUploadDeps, uploadBlob } from '../blob';
import { readMp4Facts, type Mp4Facts } from './mp4-facts';
import { extractPoster, type PosterSources } from './poster';

export type VideoFactsDeps = BlobUploadDeps & {
  database: Database;
  log: (message: string) => void;
  poster?: Pick<PosterSources, 'run' | 'platform'>;
};

const noFacts: VideoFacts = {
  poster: null,
  durationSeconds: null,
  width: null,
  height: null,
};

// ISO base media file format: the containers whose movie box can be read here.
const readableMimes: ReadonlySet<string> = new Set([
  'video/mp4',
  'video/x-m4v',
  'video/quicktime',
]);

type StoredVideo = { mime: string };

const storedVideo = (
  database: Database,
  blobId: string,
): StoredVideo | undefined => {
  const stored = database
    .select({ mime: blob.mime })
    .from(blob)
    .where(eq(blob.id, blobId))
    .get();

  return stored?.mime.startsWith('video/') ? stored : undefined;
};

const blobExists = (database: Database, blobId: string): boolean =>
  database
    .select({ id: blob.id })
    .from(blob)
    .where(eq(blob.id, blobId))
    .get() !== undefined;

// Beside the Blobs, so a Server moved with its folder takes what it learned along.
const factsFileOf = (blobsFolder: string, blobId: string): string =>
  join(dirname(blobsFolder), 'video-facts', `${blobId}.json`);

async function readCached(
  deps: VideoFactsDeps,
  blobId: string,
): Promise<VideoFacts | undefined> {
  const text = await readFile(
    factsFileOf(deps.blobsFolder, blobId),
    'utf8',
  ).catch((error: NodeJS.ErrnoException): undefined => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });

  const facts = parseFacts(text);

  // An unused Blob is removed a day after it was stored, poster included, so a poster that is gone is made again.
  return facts && posterKept(deps.database, facts) ? facts : undefined;
}

// A file that is not the facts of a video is a file the Server did not write, and is written over.
function parseFacts(text: string | undefined): VideoFacts | undefined {
  if (text === undefined) return undefined;

  try {
    return VideoFacts.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

const posterKept = (database: Database, facts: VideoFacts): boolean =>
  facts.poster === null || blobExists(database, facts.poster.blobId);

async function writeCached(
  deps: VideoFactsDeps,
  blobId: string,
  facts: VideoFacts,
): Promise<void> {
  const file = factsFileOf(deps.blobsFolder, blobId);
  const partial = `${file}.${randomUUID()}.partial`;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(partial, JSON.stringify(facts));
  await rename(partial, file);
}

type Video = { blobId: string; path: string; mime: string };

async function storePoster(
  deps: VideoFactsDeps,
  video: Video,
  report: PosterSources['report'],
): Promise<BlobRef | null> {
  try {
    const frame = await extractPoster(video, { ...deps.poster, report });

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

async function compute(
  deps: VideoFactsDeps,
  video: Video,
  report: PosterSources['report'],
): Promise<VideoFacts> {
  const movie: Mp4Facts = readableMimes.has(video.mime)
    ? await readMp4Facts(video.path)
    : noFacts;

  return { ...movie, poster: await storePoster(deps, video, report) };
}

/*
 * What a video's card draws before it plays: a poster frame and the video's length and shape.
 * What the Server learned is kept in a small file per video, so a restart does not make the frame again, and two Devices asking at once share one answer.
 */
export function createVideoFacts(
  deps: VideoFactsDeps,
): (blobId: string) => Promise<VideoFacts> {
  const inFlight = new Map<string, Promise<VideoFacts>>();
  const told = new Set<string>();

  // A missing tool fails for every video, so each is named once.
  const report: PosterSources['report'] = (tool, reason) => {
    if (told.has(tool)) return;
    told.add(tool);
    deps.log(`Video poster: ${tool} failed: ${reason}`);
  };

  const learn = async (blobId: string): Promise<VideoFacts> => {
    const stored = storedVideo(deps.database, blobId);

    if (!stored) return noFacts;
    const cached = await readCached(deps, blobId);

    if (cached) return cached;

    const path = join(deps.blobsFolder, blobId);

    const facts = await compute(
      deps,
      { blobId, path, mime: stored.mime },
      report,
    );

    await writeCached(deps, blobId, facts);

    return facts;
  };

  return (blobId) => {
    const running = inFlight.get(blobId);

    if (running) return running;
    const started = learn(blobId).finally(() => inFlight.delete(blobId));
    inFlight.set(blobId, started);

    return started;
  };
}
