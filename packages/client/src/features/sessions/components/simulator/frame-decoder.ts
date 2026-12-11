import type { SimulatorFrame } from '@repo/contracts';
import { avcCodecOf } from './h264-codec';

const bytesOf = (data: string): Uint8Array =>
  Uint8Array.from(atob(data), (char) => char.charCodeAt(0));

interface Size {
  width: number;
  height: number;
}

/*
 * The canvas holds one pixel per screen pixel of the box it is shown in, so the browser never stretches it again after the
 * draw; a canvas not laid out yet holds the frame's own size.
 */
export function canvasPixels(
  shown: Size,
  pixelRatio: number,
  frame: Size,
): Size {
  if (shown.width <= 0 || shown.height <= 0) return frame;

  return {
    width: Math.round(shown.width * pixelRatio),
    height: Math.round(shown.height * pixelRatio),
  };
}

const half = ({ width, height }: Size): Size => ({
  width: Math.ceil(width / 2),
  height: Math.ceil(height / 2),
});

/*
 * The sizes a frame passes through on its way to the canvas. A browser draws a video frame with one bilinear sample per
 * pixel, so shrinking it more than twofold in one draw skips pixels and breaks up text; halving first keeps every draw
 * under twofold.
 */
export function halvings(frame: Size, canvas: Size): Size[] {
  const steps: Size[] = [];

  for (
    let next = half(frame);
    next.width >= canvas.width && next.height >= canvas.height;
    next = half(next)
  )
    steps.push(next);

  return steps;
}

// WebCodecs takes Annex-B H264 when told so; the DOM typings do not list the setting yet.
const annexB = { format: 'annexb' };

/*
 * Decodes the device's H264 onto a canvas. It starts at the first keyframe, since only a keyframe carries the parameter sets,
 * and starts over at the next one if the decoder fails.
 */
export class FrameDecoder {
  private decoder: VideoDecoder | undefined;
  private stamp = 0;
  private readonly scratch: OffscreenCanvas[] = [];

  public constructor(private readonly canvas: HTMLCanvasElement) {}

  public push({ width, height, keyframe, data }: SimulatorFrame): void {
    const bytes = bytesOf(data);
    const codec = keyframe ? avcCodecOf(bytes) : undefined;

    if (codec && this.decoder?.state !== 'configured')
      this.start(codec, { width, height });

    if (this.decoder?.state !== 'configured') return;

    this.stamp += 1;

    this.decoder.decode(
      new EncodedVideoChunk({
        type: keyframe ? 'key' : 'delta',
        timestamp: this.stamp,
        data: bytes,
      }),
    );
  }

  public close(): void {
    if (this.decoder?.state !== 'closed') this.decoder?.close();
  }

  private start(codec: string, size: Size): void {
    const context = this.canvas.getContext('2d');

    this.decoder = new VideoDecoder({
      output: (frame): void => {
        if (context) this.paint(context, frame, size);
        frame.close();
      },
      error: (): void => {
        this.decoder = undefined;
      },
    });

    const config = { codec, avc: annexB };

    this.decoder.configure(config);
  }

  // Scales the frame to the canvas's screen pixels through halvings. Resizing clears a context, so it happens only on change.
  private paint(
    context: CanvasRenderingContext2D,
    frame: VideoFrame,
    size: Size,
  ): void {
    const { width, height } = canvasPixels(
      { width: this.canvas.clientWidth, height: this.canvas.clientHeight },
      globalThis.devicePixelRatio || 1,
      size,
    );

    if (this.canvas.width !== width) this.canvas.width = width;

    if (this.canvas.height !== height) this.canvas.height = height;

    const decoded = { width: frame.displayWidth, height: frame.displayHeight };
    const source = this.shrink(frame, halvings(decoded, { width, height }));

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
  }

  private shrink(frame: VideoFrame, steps: Size[]): CanvasImageSource {
    return steps.reduce<CanvasImageSource>((source, step, index) => {
      this.scratch[index] ??= new OffscreenCanvas(step.width, step.height);
      const target = this.scratch[index];

      if (target.width !== step.width) target.width = step.width;

      if (target.height !== step.height) target.height = step.height;

      target.getContext('2d')?.drawImage(source, 0, 0, step.width, step.height);

      return target;
    }, frame);
  }
}
