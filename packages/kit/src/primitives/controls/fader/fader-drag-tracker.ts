import { dragged, type FaderRange } from './fader-math';
import type { FaderProps } from './fader-props';

// A touch that has moved this far along the surface is a drag, not a tap on its content.
export const faderDragThreshold = 6;

export interface DragSource {
  orientation: NonNullable<FaderProps['orientation']>;
  disabled: boolean;
  range: FaderRange;
  value: number;
  size: { width: number; height: number };
  isRightToLeft: () => boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface Moved {
  dx: number;
  dy: number;
}

const holdToDimMs = 200;

// Decide on the first movement outside the touch slop so a swipe cannot become a dim after it starts.
export function faderPress(
  { dx, dy }: Moved,
  vertical: boolean,
  elapsed: number,
): 'wait' | 'scroll' | 'dim' {
  'worklet';

  const main = Math.abs(vertical ? dy : dx);
  const cross = Math.abs(vertical ? dx : dy);

  if (Math.max(main, cross) <= faderDragThreshold) return 'wait';

  return elapsed >= holdToDimMs && main > cross ? 'dim' : 'scroll';
}

const mainOf = (
  moved: Moved,
  orientation: DragSource['orientation'],
): number => (orientation === 'vertical' ? moved.dy : moved.dx);

const crossOf = (
  moved: Moved,
  orientation: DragSource['orientation'],
): number => (orientation === 'vertical' ? moved.dx : moved.dy);

const isAlong = (main: number, cross: number): boolean =>
  Math.abs(main) > faderDragThreshold && Math.abs(main) > Math.abs(cross);

// Whether a finger that has moved so far is dragging along the surface rather than across it.
export const along = (moved: Moved, source: DragSource): boolean =>
  !source.disabled &&
  isAlong(
    mainOf(moved, source.orientation),
    crossOf(moved, source.orientation),
  );

const ratio = (part: number, whole: number): number =>
  whole === 0 ? 0 : part / whole;

const leading = (share: number, rightToLeft: boolean): number =>
  rightToLeft ? -share : share;

// The share of the surface's length a drag covered, positive towards a larger value: up a vertical one, towards the trailing edge of a horizontal one.
export const shareOf = (moved: Moved, source: DragSource): number =>
  source.orientation === 'vertical'
    ? -ratio(moved.dy, source.size.height)
    : leading(ratio(moved.dx, source.size.width), source.isRightToLeft());

/*
 * One touch's drag, whichever event system feeds it. It holds the latest props, handed to `update` after each render,
 * so the handlers made once read the value on screen, and the value the drag began from.
 */
export class DragTracker {
  private press: Point | undefined;
  private dragging = false;
  private from = 0;
  private preview: number | undefined;
  private source: DragSource;

  public constructor(source: DragSource) {
    this.source = source;
  }

  public update(source: DragSource): void {
    this.source = source;
  }

  public begin(): void {
    this.from = this.source.value;
  }

  public previewBy(moved: Moved): number | undefined {
    const value = this.valueAt(moved);

    if (value === (this.preview ?? this.from)) return;

    this.preview = value;

    return value;
  }

  public finish(): number | undefined {
    const value = this.preview;

    this.preview = undefined;

    return value;
  }

  private valueAt(moved: Moved): number {
    return dragged(this.from, shareOf(moved, this.source), this.source.range);
  }

  public down(at: Point): void {
    this.press = at;
    this.dragging = false;
    this.begin();
  }

  // Moves the value when the touch is a drag; true on the move that makes it one, when the touch is the surface's.
  public move(at: Point, onDrag: (value: number) => void): boolean {
    const moved = this.movedTo(at);

    return moved ? this.follow(moved, onDrag) : false;
  }

  public up(): void {
    this.press = undefined;
  }

  private follow(moved: Moved, onDrag: (value: number) => void): boolean {
    const began = this.begins(moved);

    if (this.dragging) onDrag(this.valueAt(moved));

    return began;
  }

  private begins(moved: Moved): boolean {
    const began = !this.dragging && along(moved, this.source);

    this.dragging = this.dragging || began;

    return began;
  }

  private movedTo(at: Point): Moved | undefined {
    return this.press && { dx: at.x - this.press.x, dy: at.y - this.press.y };
  }
}
