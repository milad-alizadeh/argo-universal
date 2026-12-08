import { extensionOfVideoMime, unknownMime } from '@repo/contracts';
import { memoryMedia, objectUrls, type MediaStore } from './media-store-core';

// How much of a video one ranged read asks for: small enough to hold in memory, large enough that the channel's per-request cost is small.
export const videoPartBytes = 4_194_304;

/*
 * How much of a video's start is read to draw its first frame when the Server made no poster. A recording written as it
 * plays, such as WebM, or an MP4 with its index first, shows its first frame within this.
 */
export const videoStartBytes = 1_048_576;

const startSuffix = '?start';

const partialContent = 206;

const mimeOf = (response: Response): string =>
  response.headers.get('content-type') ?? unknownMime;

const notOk = (response: Response): Error =>
  new Error(`The Server answered ${response.status}`);

// `bytes 0-4194303/18874368` names the whole file's length after the slash.
function totalBytes(response: Response): number {
  const total = /\/(\d+)$/.exec(response.headers.get('content-range') ?? '');

  if (!total?.[1]) throw new Error('The Server sent a part with no length');

  return Number(total[1]);
}

const rangeOf = (start: number): string =>
  `bytes=${start}-${start + videoPartBytes - 1}`;

// AVFoundation needs a container extension on local files. The fragment belongs only to the cache key.
function videoCachePath(path: string, mime?: string): string {
  const extension = extensionOfVideoMime(mime ?? '');

  return extension === undefined ? path : `${path}#video${extension}`;
}

const requestPath = (path: string): string => path.replace(/#video\.\w+$/, '');

// Where the first bytes of the video at `path` are kept, apart from the whole video; with its `mime`, the first-frame player recognises the file too.
export const videoStartPath = (path: string, mime?: string): string =>
  videoCachePath(`${path}${startSuffix}`, mime);

/*
 * The Blobs and Plugin assets of a paired Server, read inside its channel and kept by a `MediaStore`.
 * The kit asks for a URL it can hand to an image, and a paired Server has no URL (ADR-0045), so this answers with an empty one until the bytes have come. A reader watches its own path: watching starts the read, tells that reader when the bytes arrive, and stops the read if every watcher leaves first, so a row that scrolled away does not keep the queue.
 * Where the bytes are kept is the `MediaStore`'s business: files in the App's cache directory on a phone, so a Blob is fetched once and survives a restart (#2694), and data URIs on web.
 */
export class ChannelMedia {
  private readonly reading = new Map<string, AbortController>();
  // Paths read a part at a time, such as videos, whatever else watches them.
  private readonly inParts = new Set<string>();
  private readonly preloaded = new Set<string>();
  private readonly failed = new Set<string>();
  private readonly listeners = new Map<string, Set<() => void>>();

  public constructor(
    // A Server path read as `fetch` reads it, through the channel or over loopback HTTP.
    private readonly read: (
      path: string,
      init?: RequestInit,
    ) => Promise<Response>,
    private readonly store: MediaStore = memoryMedia(objectUrls).store(''),
  ) {}

  // Told when `path` has arrived, and only then: what is drawn from another path is not asked to draw again.
  public readonly watch = (path: string, changed: () => void): (() => void) => {
    const watching = this.listeners.get(path) ?? new Set<() => void>();
    watching.add(changed);
    this.listeners.set(path, watching);
    void this.load(path);

    return () => {
      watching.delete(changed);

      if (watching.size === 0) this.abandon(path);
    };
  };

  // As `watch`, for a large file such as a video: it is read in ranged parts and written to the store as they arrive.
  public readonly watchInParts = (
    path: string,
    changed: () => void,
    mime?: string,
  ): (() => void) => {
    const key = videoCachePath(path, mime);
    this.inParts.add(key);

    return this.watch(key, changed);
  };

  // Reads `path` for a caller that cannot watch it, and keeps it whether or not anyone does.
  public preload(path: string): void {
    this.preloaded.add(path);
    void this.load(path);
  }

  // What has arrived for `path`, or an empty URL. Asking changes nothing.
  public urlFor(path: string, videoMime?: string): string {
    return this.store.find(videoCachePath(path, videoMime)) ?? '';
  }

  public failedFor(path: string): boolean {
    return this.failed.has(path);
  }

  private abandon(path: string): void {
    this.failed.delete(path);

    if (this.preloaded.has(path)) return;
    this.reading.get(path)?.abort();
    this.reading.delete(path);
  }

  private async load(path: string): Promise<void> {
    if (this.reading.has(path)) return;

    // Kept before, perhaps by an earlier run of the App: it is drawn from there and the Server is not asked.
    if (this.store.find(path) !== null) return this.heard(path);
    const reading = new AbortController();
    this.reading.set(path, reading);

    try {
      await this.fetchAndKeep(path, reading.signal);
      this.reading.delete(path);
      this.failed.delete(path);
      this.heard(path);
    } catch (cause) {
      this.reportReadFailure(path, reading, cause);
    }
  }

  private reportReadFailure(
    path: string,
    reading: AbortController,
    cause: unknown,
  ): void {
    // Forgotten, so the next watcher reads again. A read stopped on purpose is not an error.
    if (this.reading.get(path) === reading) this.reading.delete(path);

    if (reading.signal.aborted) return;

    if (this.listeners.get(path)?.size) this.failed.add(path);
    this.heard(path);
    console.error(`Could not read ${path} from the Server`, cause);
  }

  private heard(path: string): void {
    for (const listener of this.listeners.get(path) ?? []) listener();
  }

  private async fetchAndKeep(path: string, signal: AbortSignal): Promise<void> {
    const route = requestPath(path);

    if (route.endsWith(startSuffix))
      return this.fetchStartAndKeep(path, route, signal);

    if (this.inParts.has(path) && this.store.keepParts)
      return this.fetchPartsAndKeep(path, signal, this.store.keepParts);
    const response = await this.read(route, { signal });

    if (!response.ok) throw notOk(response);
    const mime = mimeOf(response);
    const bytes = new Uint8Array(await response.arrayBuffer());

    await this.store.keep(path, bytes, mime);
  }

  // One range from the start; a Server that ignores ranges sends the whole file, and only its start is read.
  private async fetchStartAndKeep(
    path: string,
    route: string,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.read(route.slice(0, -startSuffix.length), {
      signal,
      headers: { range: `bytes=0-${videoStartBytes - 1}` },
    });

    if (!response.ok) throw notOk(response);
    const mime = mimeOf(response);

    await this.store.keep(path, await firstBytes(response), mime);
  }

  // The first part says the file's length and type. Each later part is asked for once the store has the one before, so one part at a time is held in memory.
  private async fetchPartsAndKeep(
    path: string,
    signal: AbortSignal,
    keepParts: NonNullable<MediaStore['keepParts']>,
  ): Promise<void> {
    const first = await this.readPart(path, 0, signal);
    const mime = first.headers.get('content-type') ?? unknownMime;

    await keepParts(path, this.parts(path, first, signal), mime);
  }

  private async *parts(
    path: string,
    first: Response,
    signal: AbortSignal,
  ): AsyncGenerator<Uint8Array> {
    let response = first;
    let start = 0;

    for (;;) {
      const part = new Uint8Array(await response.arrayBuffer());

      yield part;

      // A Server that does not serve ranges sent the whole file at once.
      if (response.status !== partialContent) return;
      start += part.length;

      if (part.length === 0 || start >= totalBytes(response)) return;
      response = await this.readPart(path, start, signal);
    }
  }

  private async readPart(
    path: string,
    start: number,
    signal: AbortSignal,
  ): Promise<Response> {
    const response = await this.read(requestPath(path), {
      signal,
      headers: { range: rangeOf(start) },
    });

    if (!response.ok) throw notOk(response);

    return response;
  }
}

// At most `videoStartBytes` of the body; the rest is not read.
async function firstBytes(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  const bytes = new Uint8Array(videoStartBytes);
  let length = 0;

  for (let read = await reader?.read(); read && !read.done;) {
    const part = read.value.subarray(0, videoStartBytes - length);

    bytes.set(part, length);
    length += part.length;
    read = length < videoStartBytes ? await reader?.read() : undefined;
  }

  await reader?.cancel();

  return bytes.slice(0, length);
}
