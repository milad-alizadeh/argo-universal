import { expect, it } from 'vitest';
import {
  ChannelMedia,
  videoPartBytes,
  videoStartBytes,
  videoStartPath,
} from './channel-media';
import { memoryMedia } from './media-store-core';
import type { MediaStore } from './media-store-core';

const videoPath = '/blobs/video';

// A video one and a half parts long, each byte its own position, so a part out of place shows.
const video = new Uint8Array(videoPartBytes + videoPartBytes / 2).map(
  (_, index) => index % 251,
);

// Whether the kept file is the video, byte for byte; a deep equality over millions of bytes is too slow to report.
const isVideo = (kept: Uint8Array | undefined): boolean =>
  kept?.length === video.length &&
  kept.every((byte, index) => byte === video[index]);

interface PartStore {
  store: MediaStore;
  kept: () => Uint8Array | undefined;
}

// The Device's cache, writing a video's parts in order as they come.
function partStore(): PartStore {
  let kept: Uint8Array | undefined;

  return {
    kept: () => kept,
    store: {
      find: (path) => (kept ? `file:///cache${path}` : null),
      keep: () => Promise.reject(new Error('A video is kept in parts')),
      keepParts: async (path, parts) => {
        const written = new Uint8Array(video.length);
        let length = 0;

        for await (const part of parts) {
          written.set(part, length);
          length += part.length;
        }

        kept = written.subarray(0, length);

        return `file:///cache${path}`;
      },
    },
  };
}

interface Server {
  read: typeof fetch;
  ranges: (string | null)[];
}

const rangeHeader = (init: RequestInit | undefined): string | null =>
  new Headers(init?.headers).get('range');

// A Server that serves ranges as `/blobs/:id` does, or, without them, the whole file each time.
function server(ranged: boolean): Server {
  const ranges: (string | null)[] = [];

  const read: typeof fetch = (_input, init) => {
    const range = rangeHeader(init);
    ranges.push(range);

    const [, from = '0', to = '0'] =
      /bytes=(\d+)-(\d+)/.exec(range ?? '') ?? [];

    if (!ranged || range === null)
      return Promise.resolve(new Response(video, { status: 200 }));
    const end = Math.min(Number(to), video.length - 1);

    return Promise.resolve(
      new Response(video.slice(Number(from), end + 1), {
        status: 206,
        headers: {
          'content-type': 'video/mp4',
          'content-range': `bytes ${from}-${end}/${video.length}`,
        },
      }),
    );
  };

  return { read, ranges };
}

function watched(media: ChannelMedia): Promise<void> {
  return new Promise((resolve) => {
    media.watchInParts(videoPath, resolve);
  });
}

it('reads a video in ranged parts, in order, and keeps it whole', async () => {
  const { read, ranges } = server(true);
  const cache = partStore();
  const media = new ChannelMedia(read, cache.store);

  await watched(media);

  expect(ranges).toEqual([
    `bytes=0-${videoPartBytes - 1}`,
    `bytes=${videoPartBytes}-${2 * videoPartBytes - 1}`,
  ]);
  expect(isVideo(cache.kept())).toBe(true);
  expect(media.urlFor(videoPath)).toBe(`file:///cache${videoPath}`);
});

it('keeps the whole file from a Server that does not serve ranges, asking once', async () => {
  const { read, ranges } = server(false);
  const cache = partStore();

  await watched(new ChannelMedia(read, cache.store));

  expect(ranges).toHaveLength(1);
  expect(isVideo(cache.kept())).toBe(true);
});

interface HeldStore {
  store: MediaStore;
  held: (url: string) => Uint8Array | undefined;
}

// A store that keeps bytes behind a URL, so a test can read back what was kept.
function heldStore(): HeldStore {
  const held = new Map<string, Uint8Array>();

  const urls = {
    make: (bytes: Uint8Array): string => {
      const url = `memory:${held.size}`;

      held.set(url, bytes);

      return url;
    },
  };

  return { store: memoryMedia(urls).store(''), held: (url) => held.get(url) };
}

function started(media: ChannelMedia): Promise<void> {
  return new Promise((resolve) => {
    media.watch(videoStartPath(videoPath), resolve);
  });
}

it('reads only the start of a video for its first frame, in one range', async () => {
  const { read, ranges } = server(true);
  const { store, held } = heldStore();
  const media = new ChannelMedia(read, store);

  await started(media);

  expect(ranges).toEqual([`bytes=0-${videoStartBytes - 1}`]);
  const kept = held(media.urlFor(videoStartPath(videoPath)));

  expect(kept?.length).toBe(videoStartBytes);
  expect(kept?.every((byte, index) => byte === video[index])).toBe(true);
  expect(media.urlFor(videoPath)).toBe('');
});

it('keeps only the start from a Server that sends the whole file', async () => {
  const { read } = server(false);
  const { store, held } = heldStore();
  const media = new ChannelMedia(read, store);

  await started(media);

  const kept = held(media.urlFor(videoStartPath(videoPath)));

  expect(kept?.length).toBe(videoStartBytes);
});
