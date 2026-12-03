import type { SimulatorFrame } from '@repo/contracts';
import { avcCodecOf } from './h264-codec';

const bytesOf = (data: string): Uint8Array =>
  Uint8Array.from(atob(data), (char) => char.charCodeAt(0));

// WebCodecs takes Annex-B H264 when told so; the DOM typings do not list the setting yet.
const annexB = { format: 'annexb' };

/*
 * Decodes the device's H264 onto a canvas. It starts at the first keyframe, since only a keyframe carries the parameter sets,
 * and starts over at the next one if the decoder fails.
 */
export class FrameDecoder {
  private decoder: VideoDecoder | undefined;
  private stamp = 0;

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

  private start(codec: string, size: { width: number; height: number }): void {
    const context = this.canvas.getContext('2d');

    this.decoder = new VideoDecoder({
      output: (frame): void => {
        this.canvas.width = size.width;
        this.canvas.height = size.height;
        context?.drawImage(frame, 0, 0, size.width, size.height);
        frame.close();
      },
      error: (): void => {
        this.decoder = undefined;
      },
    });

    const config = { codec, avc: annexB };

    this.decoder.configure(config);
  }
}
