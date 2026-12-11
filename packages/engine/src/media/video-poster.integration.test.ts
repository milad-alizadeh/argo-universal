import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { BlobRef } from '@repo/contracts';
import { blob } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { beforeEach, expect, it, vi, type Mock } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import type { RunTool } from './poster';
import { createVideoPoster } from './video-poster';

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

const posterWith = (
  run: RunTool,
  log: (message: string) => void = (): void => {},
): ((blobId: string) => Promise<BlobRef | null>) =>
  createVideoPoster({
    database: host.database,
    databaseWriter: host.databaseWriter,
    blobsFolder: host.blobsFolder,
    log,
    poster: { run, platform: 'linux' },
  });

beforeEach(async (): Promise<void> => {
  host = await startEngineTestHost();
});

it('stores the poster frame as an image Blob under the hash of its bytes', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const poster = await posterWith(ffmpegRuns('frame'))(video.blobId);

  expect(poster).toMatchObject({
    mime: 'image/jpeg',
    blobId: createHash('sha256').update('frame').digest('hex'),
  });
});

it('makes the frame once, however often the card is drawn, and once for asks that overlap', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const run = ffmpegRuns();
  const poster = posterWith(run);

  const [first, second] = await Promise.all([
    poster(video.blobId),
    poster(video.blobId),
  ]);

  expect(await poster(video.blobId)).toEqual(first);
  expect(second).toEqual(first);
  expect(run).toHaveBeenCalledTimes(1);
});

it('makes the poster again when its Blob was removed', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');
  const run = ffmpegRuns();
  const poster = posterWith(run);
  const first = await poster(video.blobId);
  host.database
    .delete(blob)
    .where(eq(blob.id, first?.blobId ?? ''))
    .run();

  await poster(video.blobId);

  expect(run).toHaveBeenCalledTimes(2);
});

it('has no poster, and says so once, when no tool works', async (): Promise<void> => {
  const video = await upload(clip, 'video/mp4');

  const other = await upload(
    Buffer.concat([clip, Buffer.from('x')]),
    'video/mp4',
  );

  const log = vi.fn<(message: string) => void>();

  const poster = posterWith(
    () => Promise.reject(new Error('spawn ffmpeg ENOENT')),
    log,
  );

  expect(await poster(video.blobId)).toBeNull();
  await poster(other.blobId);
  expect(log).toHaveBeenCalledTimes(1);
});

it('has no poster for a Blob that is not a video, or is unknown, and runs nothing', async (): Promise<void> => {
  const text = await upload(Buffer.from('not a video'), 'text/plain');
  const run = ffmpegRuns();

  expect(await posterWith(run)(text.blobId)).toBeNull();
  expect(await posterWith(run)('0'.repeat(64))).toBeNull();
  expect(run).not.toHaveBeenCalled();
});

it.skipIf(process.platform !== 'darwin')(
  'makes a poster of a real MP4 with Quick Look through media.poster',
  async (): Promise<void> => {
    const video = await upload(clip, 'video/mp4');

    expect(
      await host.caller.media.poster({ blobId: video.blobId }),
    ).toMatchObject({
      mime: expect.stringMatching(/^image\//),
    });
  },
  30_000,
);
