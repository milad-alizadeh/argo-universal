import type { Terminal } from '@xterm/xterm';

// A finger moves this far before a touch counts as a swipe, so a tap still focuses the terminal.
const swipeSlop = 8;

type Swipe = {
  startX: number;
  startY: number;
  swiping: boolean;
  rowsMoved: number;
};

// xterm.js does not scroll on touch, so a vertical swipe on a phone did nothing (#2708). A swipe scrolls the scrollback by whole rows, or goes to xterm as wheel input where a mouse wheel would not scroll it either.
export function scrollOnSwipe(
  host: HTMLElement,
  terminal: Terminal,
): () => void {
  let swipe: Swipe | undefined;

  const start = (event: TouchEvent): void => {
    const touch = singleTouch(event);

    swipe = touch && {
      startX: touch.clientX,
      startY: touch.clientY,
      swiping: false,
      rowsMoved: 0,
    };
  };

  const move = (event: TouchEvent): void => {
    const touch = singleTouch(event);

    if (!swipe || !touch) return;

    if (!swipe.swiping && !isVerticalSwipe(swipe, touch)) return;

    swipe.swiping = true;
    event.preventDefault();
    scrollRows(terminal, takeRowsMoved(swipe, touch, terminal), touch);
  };

  const end = (): void => {
    swipe = undefined;
  };

  host.addEventListener('touchstart', start, { passive: true });
  host.addEventListener('touchmove', move, { passive: false });
  host.addEventListener('touchend', end);
  host.addEventListener('touchcancel', end);

  return (): void => {
    host.removeEventListener('touchstart', start);
    host.removeEventListener('touchmove', move);
    host.removeEventListener('touchend', end);
    host.removeEventListener('touchcancel', end);
  };
}

const singleTouch = (event: TouchEvent): Touch | undefined =>
  event.touches.length === 1 ? event.touches[0] : undefined;

const isVerticalSwipe = (swipe: Swipe, touch: Touch): boolean => {
  const vertical = Math.abs(touch.clientY - swipe.startY);

  return (
    vertical >= swipeSlop && vertical > Math.abs(touch.clientX - swipe.startX)
  );
};

// Counts off the whole rows the finger has moved since the last step; a finger moving up the screen scrolls on, towards later output.
function takeRowsMoved(swipe: Swipe, touch: Touch, terminal: Terminal): number {
  const screen = drawnScreen(terminal);

  if (!screen?.clientHeight || !terminal.rows) return 0;

  const rowHeight = screen.clientHeight / terminal.rows;
  const rows = Math.trunc((swipe.startY - touch.clientY) / rowHeight);
  const step = rows - swipe.rowsMoved;

  swipe.rowsMoved = rows;

  return step;
}

function scrollRows(terminal: Terminal, rows: number, touch: Touch): void {
  if (!rows) return;

  if (scrollsScrollback(terminal)) {
    terminal.scrollLines(rows);

    return;
  }

  // xterm turns a wheel event on its screen into the program's mouse report, or into arrow keys on the alternate screen, as for a mouse wheel.
  for (let row = 0; row < Math.abs(rows); row += 1)
    drawnScreen(terminal)?.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
        deltaY: Math.sign(rows),
        clientX: touch.clientX,
        clientY: touch.clientY,
      }),
    );
}

// X10 mouse reports carry no wheel, so a program that asked only for them still has its scrollback scrolled.
const scrollsScrollback = (terminal: Terminal): boolean =>
  ['none', 'x10'].includes(terminal.modes.mouseTrackingMode) &&
  terminal.buffer.active.type === 'normal';

// xterm gives its drawn screen no role; it reads wheel events from it.
const drawnScreen = (terminal: Terminal): Element | null | undefined =>
  terminal.element?.querySelector('.xterm-screen');
