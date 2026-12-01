import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BlobRef, VideoFacts } from '@repo/contracts';
import { blob } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { beforeEach, expect, it, vi, type Mock } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import type { RunTool } from './poster';
import { createVideoFacts, type VideoFactsDeps } from './video-facts';

// The bundled sample clip, read from the mocks package as a file rather than as the asset a bundler would make of it.
const clip = readFileSync(
  createRequire(import.meta.url).resolve('@repo/mocks/media/clip.mp4'),
);

let host: Awaited<ReturnType<typeof startEngineTestHost>>;

const upload = async (bytes: Buffer, type: string): Promise<BlobRef> => {
  const form = new FormData();
  form.set('file', new File([bytes], 'file', { type }));

  return host.caller.blob.upload(form);
};

const ffmpegRuns = (frame = 'jpeg bytes'): Mock<RunTool> =>
  vi.fn<RunTool>(async (command, args) => {
    if (command !== 'ffmpeg') throw new Error('no such tool');
    await writeFile(args.at(-1) ?? '', frame);
  });

const factsWith = (
  run: RunTool,
  log: (message: string) => void = (): void => {},
): ((blobId: string) => Promise<VideoFacts>) => {
  const deps: VideoFactsDeps = {
    database: host.database,
    databaseWriter: host.databaseWriter,
    blobsFolder: host.blobsFolder,
    log,
    poster: { run, platform: 'linux' },
  };

  return createVideoFacts(deps);
};

beforeEach(async (): Promise<void> => {
  host = await startEngineTestHost();
});

it('reads a real MP4 and stores its poster frame as an image Blob', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const facts = await factsWith(ffmpegRuns())(video.blobId);

  expect(facts.durationSeconds).toBeGreaterThan(0);
  expect(facts.width).toBeGreaterThan(0);
  expect(facts.height).toBeGreaterThan(0);
  expect(facts.poster).toMatchObject({ mime: 'image/jpeg' });
});

it('stores the poster under the hash of its bytes', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const facts = await factsWith(ffmpegRuns('frame'))(video.blobId);

  expect(facts.poster?.blobId).toBe(
    createHash('sha256').update('frame').digest('hex'),
  );
});

it('keeps what it learned in a file, so a second ask runs no tool', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const run = ffmpegRuns();
  const first = await factsWith(run)(video.blobId);
  const again = await factsWith(run)(video.blobId);

  expect(again).toEqual(first);
  expect(run).toHaveBeenCalledTimes(1);
  expect(readdirSync(join(host.home, 'video-facts'))).toEqual([
    `${video.blobId}.json`,
  ]);
});

it('shares one run between asks that overlap', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const run = ffmpegRuns();
  const facts = factsWith(run);

  const [first, second] = await Promise.all([
    facts(video.blobId),
    facts(video.blobId),
  ]);

  expect(second).toEqual(first);
  expect(run).toHaveBeenCalledTimes(1);
});

it('makes the poster again when its Blob was removed', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const run = ffmpegRuns();
  const first = await factsWith(run)(video.blobId);
  host.database
    .delete(blob)
    .where(eq(blob.id, first.poster?.blobId ?? ''))
    .run();

  await factsWith(run)(video.blobId);

  expect(run).toHaveBeenCalledTimes(2);
});

it('has no poster, and says so once, when no tool works', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');

  const other = await upload(
    Buffer.concat([clip, Buffer.from('x')]),
    'video/mp4',
  );

  const log = vi.fn<(message: string) => void>();

  const facts = factsWith(
    () => Promise.reject(new Error('spawn ffmpeg ENOENT')),
    log,
  );

  expect(await facts(video.blobId)).toMatchObject({
    poster: null,
    width: expect.any(Number),
  });
  await facts(other.blobId);
  expect(log).toHaveBeenCalledTimes(1);
});

it('has only nulls for a Blob that is not a video, or is unknown', async (): Promise<void> => {
  const image = await upload(Buffer.from('not a video'), 'text/plain');
  const run = ffmpegRuns();

  const nulls = {
    poster: null,
    durationSeconds: null,
    width: null,
    height: null,
  };

  expect(await factsWith(run)(image.blobId)).toEqual(nulls);
  expect(await factsWith(run)('0'.repeat(64))).toEqual(nulls);
  expect(run).not.toHaveBeenCalled();
  expect(existsSync(join(host.home, 'video-facts'))).toBe(false);
});

it('has no length for a WebM, which it cannot read, but still looks for a poster', async (): Promise<void> => {
  const video = await upload(Buffer.from('webm bytes'), 'video/webm');

  expect(await factsWith(ffmpegRuns())(video.blobId)).toMatchObject({
    durationSeconds: null,
    width: null,
    height: null,
    poster: expect.any(Object),
  });
});

it.skipIf(process.platform !== 'darwin')(
  'makes a poster of a real MP4 with QuickLook through media.video',
  async (): Promise<void> => {
    const video = await upload(clip, 'video/mp4');
    const facts = await host.caller.media.video({ blobId: video.blobId });

    expect(facts.poster).toMatchObject({
      mime: expect.stringMatching(/^image\//),
    });
    expect(facts.durationSeconds).toBeGreaterThan(0);
  },
  30_000,
);
