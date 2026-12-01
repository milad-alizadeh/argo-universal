import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { extractPoster, type RunTool } from './poster';

type Video = { path: string; mime: string };

let folder: string;

let video: Video;

const posterFolders = (): string[] =>
  readdirSync(tmpdir()).filter((name) => name.startsWith('argo-poster-'));

beforeEach((): void => {
  folder = mkdtempSync(join(tmpdir(), 'poster-'));
  video = { path: join(folder, 'blob'), mime: 'video/mp4' };
  writeFileSync(video.path, 'video');
});

afterEach((): void => {
  rmSync(folder, { recursive: true, force: true });
});

// Stands in for ffmpeg: writes the frame where its last argument says.
const ffmpegWrites =
  (frame: string): RunTool =>
  async (command, args) => {
    if (command !== 'ffmpeg') throw new Error(`no ${command}`);
    writeFileSync(args.at(-1) ?? '', frame);
  };

// Stands in for a Mac with no ffmpeg: QuickLook writes `<file name>.png` into the folder it is given.
const quickLookWrites: RunTool = async (command, args) => {
  if (command === 'ffmpeg') throw new Error('spawn ffmpeg ENOENT');
  const named = args.at(-1) ?? '';

  expect(named).toMatch(/video\.mp4$/);
  writeFileSync(`${named}.png`, 'png bytes');
};

const noTool: RunTool = () => Promise.reject(new Error('spawn ffmpeg ENOENT'));

const writesNothing: RunTool = () => Promise.resolve();

it('takes a frame half a second in with ffmpeg, scaled to 640 wide', async (): Promise<void> => {
  const run = vi.fn<RunTool>(ffmpegWrites('jpeg bytes'));

  const frame = await extractPoster(video, {
    run,
    platform: 'linux',
    report: vi.fn<(tool: string, reason: string) => void>(),
  });

  expect(frame).toEqual({
    bytes: Buffer.from('jpeg bytes'),
    mime: 'image/jpeg',
  });
  expect(run).toHaveBeenCalledExactlyOnceWith('ffmpeg', [
    '-y',
    '-ss',
    '0.5',
    '-i',
    video.path,
    '-frames:v',
    '1',
    '-vf',
    'scale=640:-2',
    expect.stringMatching(/poster\.jpg$/),
  ]);
});

it('falls back to QuickLook on a Mac, naming the file with an extension', async (): Promise<void> => {
  const report = vi.fn<(tool: string, reason: string) => void>();

  const frame = await extractPoster(video, {
    run: quickLookWrites,
    platform: 'darwin',
    report,
  });

  expect(frame).toEqual({ bytes: Buffer.from('png bytes'), mime: 'image/png' });
  expect(report).toHaveBeenCalledExactlyOnceWith(
    'ffmpeg',
    expect.stringContaining('ENOENT'),
  );
});

it('has no frame when no tool can make one, and leaves no folder behind', async (): Promise<void> => {
  const before = posterFolders();

  const frame = await extractPoster(video, {
    run: noTool,
    platform: 'linux',
    report: vi.fn<(tool: string, reason: string) => void>(),
  });

  expect(frame).toBeNull();
  expect(posterFolders()).toEqual(before);
});

it('has no frame when a tool exits without writing one', async (): Promise<void> => {
  const frame = await extractPoster(video, {
    run: writesNothing,
    platform: 'linux',
    report: vi.fn<(tool: string, reason: string) => void>(),
  });

  expect(frame).toBeNull();
});
