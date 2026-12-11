import { describe, expect, it } from 'vitest';
import { initialCamera, worldPoint } from './canvas-camera';
import { CanvasGesture } from './canvas-gesture';
import type { Camera, Point } from './canvas-props';
import { framePointers } from './canvas-touch-points';

// Fingers recorded in the diagram viewer on an iOS Simulator, and the frame's page origin measured there.
interface RecordedTouch {
  identifier: number;
  pageX: number;
  pageY: number;
}

const frameOrigin: Point = { x: 8, y: 49.7 };

const touch = (
  identifier: number,
  [pageX, pageY]: [number, number],
): RecordedTouch => ({ identifier, pageX, pageY });

// Two fingers spreading from 300 points apart to 402, each along the same line.
const spread: RecordedTouch[][] = [
  [touch(0, [51, 420]), touch(1, [351, 420])],
  [touch(0, [41, 420]), touch(1, [361, 420])],
  [touch(0, [31, 420]), touch(1, [371, 420])],
  [touch(0, [21, 420]), touch(1, [381, 420])],
  [touch(0, [11, 420]), touch(1, [391, 420])],
  [touch(0, [1, 420]), touch(1, [401, 420])],
  [touch(0, [0, 420]), touch(1, [402, 420])],
];

// One finger travelling 151.7 points to the left across the drawing.
const drag: RecordedTouch[][] = [
  [touch(1, [157.7, 430])],
  [touch(1, [133.3, 430])],
  [touch(1, [103, 430])],
  [touch(1, [72.7, 430])],
  [touch(1, [42.3, 430])],
  [touch(1, [6, 430])],
];

function cameraOf(trace: RecordedTouch[][]): Camera {
  const gesture = new CanvasGesture();
  const [down = [], ...moves] = trace;
  let camera = initialCamera;

  for (const pointer of framePointers(down, frameOrigin))
    gesture.begin(pointer, camera);

  for (const frame of moves)
    for (const pointer of framePointers(frame, frameOrigin))
      camera = gesture.move(pointer) ?? camera;

  return camera;
}

const centreOf = (touches: RecordedTouch[]): Point => ({
  x: touches.reduce((total, { pageX }) => total + pageX, 0) / touches.length,
  y: touches.reduce((total, { pageY }) => total + pageY, 0) / touches.length,
});

const framed = (point: Point): Point => ({
  x: point.x - frameOrigin.x,
  y: point.y - frameOrigin.y,
});

describe('a gesture on a drawing the camera itself moves', () => {
  it('scales by as much as the fingers spread', () => {
    expect(cameraOf(spread).scale).toBeCloseTo(402 / 300, 2);
  });

  it('holds the drawing still between the spreading fingers', () => {
    const start = framed(centreOf(spread[0] ?? []));
    const end = framed(centreOf(spread.at(-1) ?? []));
    const held = worldPoint(start, initialCamera);

    expect(worldPoint(end, cameraOf(spread))).toEqual({
      x: expect.closeTo(held.x, 1),
      y: expect.closeTo(held.y, 1),
    });
  });

  it('pans by as far as the finger travelled', () => {
    expect(cameraOf(drag).x).toBeCloseTo(6 - 157.7, 1);
  });
});
