import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import { jsonCodec } from '../../lib/json-codec';
import type { Values } from './peach-browser';
import type { PeachFrame } from './peach-ports';

// The name the page calls to hand a frame over.
export const frameBinding = 'argoFrame';

const bitsPerSecond = 6_000_000;

// A viewer that lost its place picks up at the next keyframe, so one is never far off.
const keyframeEveryMs = 2_000;

// A screen that does not change is sent again this often, which also tells the Server the page still runs.
const stillEveryMs = 1_000;

// Frames waiting in the encoder before the page skips one.
const encoderQueue = 2;

/*
 * The canvases that make up the device's screen, back to front. Peach names each layer of it, the Home Screen, an app and the
 * status bar, and keeps one that does not show without a box or a pixel in size; the phone's body has no name.
 */
export const screenLayers = `(() =>
  [...document.querySelectorAll('canvas[data-surface-id]')]
    .filter((canvas) => canvas.width > 300 && canvas.height > 300 && canvas.getBoundingClientRect().width > 0)
    .map((canvas) => ({ canvas, order: Number(getComputedStyle(canvas).zIndex) || 0 }))
    .sort((a, b) => a.order - b.order)
    .map(({ canvas }) => canvas))`;

/*
 * Films the screen for one viewer: on each of the page's own frames it joins the layers, and encodes them when one changed.
 * Peach draws the layers from a worker, and a canvas's capture stream is what tells that one was drawn again. Running it again
 * for a viewer starts that viewer's video afresh.
 */
const film = `((viewer) => {
  const videos = (globalThis.argoVideos ??= new Map());
  videos.get(viewer)?.();
  const layersOf = ${screenLayers};
  const tracks = new Map();
  const joined = new OffscreenCanvas(2, 2);
  const context = joined.getContext('2d', { alpha: false });
  let running = true;
  let changed = true;
  let shown = '';
  let sentAt = 0;
  let keyAt = -Infinity;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      globalThis.${frameBinding}(JSON.stringify({
        viewer, keyframe: chunk.type === 'key', width: joined.width, height: joined.height, data: bytes.toBase64(),
      }));
    },
    error: () => stop(),
  });
  const watch = async (canvas) => {
    const [track] = canvas.captureStream().getVideoTracks();
    tracks.set(canvas, track);
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      next.value.close();
      changed = true;
    }
  };
  const stop = () => {
    running = false;
    videos.delete(viewer);
    for (const track of tracks.values()) track.stop();
    if (encoder.state !== 'closed') encoder.close();
  };
  const resize = (width, height) => {
    if (joined.width === width && joined.height === height) return;
    joined.width = width;
    joined.height = height;
    keyAt = -Infinity;
    encoder.configure({
      codec: 'avc1.42E02A', width, height, framerate: 60, bitrate: ${bitsPerSecond}, latencyMode: 'realtime',
      avc: { format: 'annexb' },
    });
  };
  const film = () => {
    if (!running) return;
    requestAnimationFrame(film);
    const layers = layersOf();
    if (layers.length === 0) return;
    for (const [canvas, track] of tracks) if (!canvas.isConnected) { track?.stop(); tracks.delete(canvas); }
    for (const layer of layers) if (!tracks.has(layer)) { tracks.set(layer, undefined); watch(layer).catch(() => {}); }
    const order = layers.map((layer) => [...tracks.keys()].indexOf(layer)).join();
    const now = performance.now();
    if (!changed && order === shown && now - sentAt < ${stillEveryMs}) return;
    if (encoder.encodeQueueSize > ${encoderQueue}) return;
    resize(layers[0].width & ~1, layers[0].height & ~1);
    for (const layer of layers) context.drawImage(layer, 0, 0, joined.width, joined.height);
    const keyFrame = now - keyAt >= ${keyframeEveryMs};
    const frame = new VideoFrame(joined, { timestamp: now * 1000 });
    encoder.encode(frame, { keyFrame });
    frame.close();
    changed = false;
    shown = order;
    sentAt = now;
    if (keyFrame) keyAt = now;
  };
  videos.set(viewer, stop);
  requestAnimationFrame(film);
})`;

export const startVideo = (viewer: string): string =>
  `${film}(${JSON.stringify(viewer)})`;

export const stopVideo = (viewer: string): string =>
  `globalThis.argoVideos?.get(${JSON.stringify(viewer)})?.()`;

const Filmed = z.object({
  viewer: z.string(),
  keyframe: z.boolean(),
  width: z.number().positive(),
  height: z.number().positive(),
  data: z.string(),
});

export type Filmed = z.infer<typeof Filmed>;

const Called = z.object({
  name: z.literal(frameBinding),
  payload: jsonCodec(Filmed),
});

const rejections = createRejectionCounter('Peach video');

// The frame a page's call hands over. One that is not a frame is reported and counted, and the video goes on.
export function filmedIn(params: Values): Filmed | undefined {
  const called = Called.safeParse(params);

  if (!called.success) rejections.report('unrecognised frame', called.error);

  return called.data?.payload;
}

// Half a second of video at most waits for a viewer.
const mostWaiting = 30;

/*
 * One viewer's frames in order. A viewer too slow to take them loses what waits and goes on from the next keyframe, so it shows
 * the present instead of falling behind.
 */
export class FrameQueue {
  private frames: PeachFrame[] = [];
  private untilKeyframe = true;
  private wake: (() => void) | undefined;

  public push(frame: PeachFrame): void {
    if (this.frames.length >= mostWaiting) {
      this.frames = [];
      this.untilKeyframe = true;
    }

    if (this.untilKeyframe && !frame.keyframe) return;

    this.untilKeyframe = false;
    this.frames.push(frame);
    this.wake?.();
  }

  // The next frame, or nothing once `ms` passed or the queue was woken without one.
  public async take(ms: number): Promise<PeachFrame | undefined> {
    if (this.frames.length === 0)
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);

        this.wake = (): void => {
          clearTimeout(timer);
          resolve();
        };
      });

    this.wake = undefined;

    return this.frames.shift();
  }

  public readonly end = (): void => this.wake?.();
}
