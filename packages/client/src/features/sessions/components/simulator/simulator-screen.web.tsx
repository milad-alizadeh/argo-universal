import { useEffect, useRef, type PointerEvent, type ReactElement } from 'react';
import { FrameDecoder } from './frame-decoder';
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

// Paints the device's frames into the canvas for as long as it is shown.
function usePaintedFrames(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  listen: SimulatorScreenProps['listen'],
): void {
  useEffect(() => {
    if (!canvas.current) return;

    const decoder = new FrameDecoder(canvas.current);
    const stop = listen((frame) => decoder.push(frame));

    return (): void => {
      stop();
      decoder.close();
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

  usePaintedFrames(canvas, listen);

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
