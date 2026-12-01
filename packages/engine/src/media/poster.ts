import { execFile } from 'node:child_process';
import { link, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { extensionOfVideoMime } from './media-kinds';

const execFileAsync = promisify(execFile);

const toolTimeoutMs = 10_000;

const posterWidth = 640;

// Runs one program with its arguments and no shell; a test substitutes one that runs nothing.
export type RunTool = (command: string, args: string[]) => Promise<void>;

export const runTool: RunTool = async (command, args) => {
  await execFileAsync(command, args, { timeout: toolTimeoutMs });
};

export type PosterFrame = { bytes: Buffer; mime: 'image/jpeg' | 'image/png' };

type PosterJob = {
  videoPath: string;
  mime: string;
  folder: string;
  run: RunTool;
};

type Maker = {
  name: string;
  make: (job: PosterJob) => Promise<PosterFrame>;
};

// Half a second in skips the black first frame many recorders write.
async function ffmpegFrame(job: PosterJob): Promise<PosterFrame> {
  const out = join(job.folder, 'poster.jpg');

  await job.run('ffmpeg', [
    '-y',
    '-ss',
    '0.5',
    '-i',
    job.videoPath,
    '-frames:v',
    '1',
    '-vf',
    `scale=${posterWidth}:-2`,
    out,
  ]);

  return { bytes: await readFile(out), mime: 'image/jpeg' };
}

// QuickLook is on every Mac, but it reads the file's extension and a Blob has none, so it is given a link that has one.
async function quickLookFrame(job: PosterJob): Promise<PosterFrame> {
  const extension = extensionOfVideoMime(job.mime) ?? '.mp4';
  const named = join(job.folder, `video${extension}`);

  await link(job.videoPath, named).catch(() => symlink(job.videoPath, named));
  await job.run('qlmanage', [
    '-t',
    '-s',
    String(posterWidth),
    '-o',
    job.folder,
    named,
  ]);

  // It writes `<file name>.png` into the folder it is given.
  const bytes = await readFile(join(job.folder, `${basename(named)}.png`));

  return { bytes, mime: 'image/png' };
}

const makers = (platform: NodeJS.Platform): Maker[] => [
  { name: 'ffmpeg', make: ffmpegFrame },
  ...(platform === 'darwin'
    ? [{ name: 'QuickLook', make: quickLookFrame }]
    : []),
];

export type PosterSources = {
  run?: RunTool;
  platform?: NodeJS.Platform;
  // Told of each tool that could not make a frame; a tool that is missing fails every time, so the caller decides how often to say so.
  report: (tool: string, reason: string) => void;
};

/*
 * A frame from near the start of a video: ffmpeg when it is installed, otherwise QuickLook on a Mac, otherwise nothing.
 * The tools write into a folder of their own that is removed when they finish, and are given the file by path, never through a shell.
 */
export async function extractPoster(
  video: { path: string; mime: string },
  sources: PosterSources,
): Promise<PosterFrame | null> {
  const folder = await mkdtemp(join(tmpdir(), 'argo-poster-'));

  const job: PosterJob = {
    videoPath: video.path,
    mime: video.mime,
    folder,
    run: sources.run ?? runTool,
  };

  try {
    return await firstFrame(
      makers(sources.platform ?? process.platform),
      job,
      sources.report,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function firstFrame(
  options: Maker[],
  job: PosterJob,
  report: PosterSources['report'],
): Promise<PosterFrame | null> {
  for (const maker of options) {
    try {
      return await maker.make(job);
    } catch (error) {
      report(maker.name, String(error));
    }
  }

  return null;
}
