import { useEffect, useRef, type PointerEvent, type ReactElement } from 'react';
import { avcCodecOf } from './h264-codec';
import type {
  ScreenPoint,
  SimulatorScreenProps,
} from './simulator-screen-props';
import { gestureOf } from './touch-gesture';

type Press = { from: ScreenPoint; at: number };

const pointOf = (event: PointerEvent<HTMLCanvasElement>): ScreenPoint => {
  const box = event.currentTarget.getBoundingClientRect();

  return {
    x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
    y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
  };
};

// Decodes the device's H264 into the canvas as frames arrive; a frame the decoder rejects waits for the next keyframe.
function useDecodedFrames(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  listen: SimulatorScreenProps['listen'],
): void {
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    let decoder: VideoDecoder | undefined;
    let last = 0;

    const stop = listen(({ width, height, keyframe, data }) => {
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      const codec = keyframe ? avcCodecOf(bytes) : undefined;

      if (codec && decoder?.state !== 'configured') {
        decoder = new VideoDecoder({
          output: (frame) => {
            if (canvas.current) {
              canvas.current.width = width;
              canvas.current.height = height;
              context?.drawImage(frame, 0, 0, width, height);
            }

            frame.close();
          },
          error: () => (decoder = undefined),
        });
        // The Annex-B format is in the WebCodecs registry; the DOM typings do not list it yet.
        const config = { codec, avc: { format: 'annexb' } };

        decoder.configure(config);
      }

      if (decoder?.state !== 'configured') return;
      last += 1;
      decoder.decode(
        new EncodedVideoChunk({
          type: keyframe ? 'key' : 'delta',
          timestamp: last,
          data: bytes,
        }),
      );
    });

    return (): void => {
      stop();
      if (decoder?.state !== 'closed') decoder?.close();
    };
  }, [canvas, listen]);
}

// The device's picture on a canvas. A press and release become a tap or one swipe; the protocol has no live drag.
export function SimulatorScreen({
  listen,
  onTap,
  onSwipe,
}: SimulatorScreenProps): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const press = useRef<Press>(null);

  useDecodedFrames(canvas, listen);

  return (
    <canvas
      ref={canvas}
      aria-label="Simulator screen"
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      onPointerDown={(event) => {
        press.current = { from: pointOf(event), at: event.timeStamp };
      }}
      onPointerUp={(event) => {
        const start = press.current;
        press.current = null;
        if (!start) return;

        const gesture = gestureOf(
          start.from,
          pointOf(event),
          event.timeStamp - start.at,
        );

        if (gesture.kind === 'tap') onTap(gesture.at);
        else onSwipe(gesture.from, gesture.to, gesture.durationMs);
      }}
    />
  );
}
