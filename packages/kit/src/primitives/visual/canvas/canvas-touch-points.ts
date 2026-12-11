import type { NativeTouchEvent } from 'react-native';
import type { CanvasPointer } from './canvas-gesture';
import type { Point } from './canvas-props';

/*
 * A touch carries its location in the view it landed on, which inside a frame is the drawing the camera moves,
 * so a gesture that read it would read its own last answer back as input. pageX is the one space every touch
 * shares, and the frame's page origin turns it into the frame point the camera works in.
 */
export type FrameTouch = Pick<
  NativeTouchEvent,
  'identifier' | 'pageX' | 'pageY'
>;

export const framePoint = (touch: FrameTouch, origin: Point): Point => ({
  x: touch.pageX - origin.x,
  y: touch.pageY - origin.y,
});

export const framePointers = (
  touches: readonly FrameTouch[],
  origin: Point,
): CanvasPointer[] =>
  touches.map((touch) => ({
    id: touch.identifier,
    point: framePoint(touch, origin),
  }));
