import { useEffect, useRef, type PointerEvent, type ReactElement } from 'react';
import { FrameDecoder } from './frame-decoder';
import { LiveFinger } from './live-finger';
import type {
  ScreenPoint,
  ScreenTouch,
  SimulatorScreenProps,
} from './simulator-screen-props';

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

/*
 * The device's picture on a canvas. The pointer is one finger on the device, sent live: it goes down on press, follows each
 * move while pressed, even outside the picture, and lifts on release or cancel (ADR-0070, live touch).
 */
export function SimulatorScreen({
  listen,
  onTouch,
}: SimulatorScreenProps): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const finger = useRef(new LiveFinger()).current;
  // The one pointer that is the finger; a second pointer or button is ignored until it lifts.
  const pointer = useRef<number | null>(null);

  usePaintedFrames(canvas, listen);

  const send = (touch: ScreenTouch | undefined): void => {
    if (touch) onTouch(touch);
  };

  // A cancelled pointer, or one whose capture was lost, lifts the finger where it last was.
  const cancel = (event: PointerEvent<HTMLCanvasElement>): void => {
    if (event.pointerId !== pointer.current) return;

    pointer.current = null;
    send(finger.cancel());
  };

  return (
    <canvas
      ref={canvas}
      aria-label="Simulator screen"
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      onPointerDown={(event) => {
        if (event.button !== 0 || pointer.current !== null) return;

        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        send(finger.press(pointOf(event)));
      }}
      onPointerMove={(event) => {
        if (event.pointerId === pointer.current)
          send(finger.move(pointOf(event)));
      }}
      onPointerUp={(event) => {
        if (event.pointerId !== pointer.current) return;

        pointer.current = null;
        send(finger.release(pointOf(event)));
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    />
  );
}
