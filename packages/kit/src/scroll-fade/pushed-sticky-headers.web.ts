import type { LegendListRef } from '@legendapp/list/react-native';
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

// Legend List draws each sticky header in a cell with an inline z-index of this and up; no other row has one.
const stickyZIndex = 1000;

const isStickyZIndex = (zIndex: string | undefined): boolean =>
  Number(zIndex ?? 0) >= stickyZIndex;

const isStickyCell = (cell: Element): cell is HTMLElement =>
  cell instanceof HTMLElement && isStickyZIndex(cell.style.zIndex);

const findStickyCells = (node: Element): HTMLElement[] =>
  [...node.querySelectorAll<HTMLElement>('[style*="z-index"]')].filter(
    isStickyCell,
  );

/*
 * Every cell is a child of one row container, so once a sticky cell is found only that container's children are read,
 * even while none of them sticks. Searching the whole list instead reads every line of every open diff, on each style
 * a fold writes.
 */
function stickyCellReader(node: Element): () => HTMLElement[] {
  let rows: Element | null = null;

  return () => {
    if (rows?.parentElement && node.contains(rows))
      return [...rows.children].filter(isStickyCell);

    const cells = findStickyCells(node);
    rows = cells[0]?.parentElement ?? null;

    return cells;
  };
}

// How far up a cell is already pushed.
const pushOf = (cell: HTMLElement): number =>
  Number(cell.dataset.stickyPush ?? 0);

/*
 * Closer than this to the last push is the same push. At a fractional pixel ratio a moved cell's measured top wobbles in
 * its last digits, so an exact match would never come (#2092).
 */
const samePushWithin = 0.01;

function setPush(cell: HTMLElement, push: number): void {
  if (Math.abs(pushOf(cell) - push) < samePushWithin) return;

  cell.dataset.stickyPush = String(push);
  cell.style.transform = push ? `translateY(${push}px)` : '';
}

// The top of the first header below the stuck one, where the stuck one has to end.
function nextTop(stuck: HTMLElement, cells: HTMLElement[]): number {
  const top = stuck.getBoundingClientRect().top - pushOf(stuck);

  return Math.min(
    ...cells.flatMap((cell) => {
      const cellTop = cell.getBoundingClientRect().top;

      return cellTop > top ? [cellTop] : [];
    }),
  );
}

/*
 * Legend List's web build sticks the active header with CSS `position: sticky` and nothing more, so the next header
 * slides over it (#2051). The stuck header is pushed up by however far the next one reaches into it, as on iOS and
 * Android, where its Reanimated build does the same.
 */
function pushStuckHeader(cells: HTMLElement[]): void {
  const stuck = cells.find((cell) => cell.style.position === 'sticky');
  const others = cells.filter((cell) => cell !== stuck);

  for (const cell of others) setPush(cell, 0);

  if (!stuck) return;

  const room = nextTop(stuck, others) - stuck.getBoundingClientRect().top;

  setPush(stuck, Math.min(0, pushOf(stuck) + room - stuck.offsetHeight));
}

const styleChanges: MutationObserverInit = {
  subtree: true,
  attributes: true,
  attributeFilter: ['style'],
  attributeOldValue: true,
};

const wasSticky = (style: string | null): boolean =>
  isStickyZIndex(/z-index:\s*(\d+)/.exec(style ?? '')?.[1]);

/*
 * Only a sticky cell's own style places a header, so only a cell that is or was sticky calls for a push. A style written
 * inside a row, by a code line or a fade, moves no header.
 */
const movesHeader = ({ target, oldValue }: MutationRecord): boolean =>
  target instanceof HTMLElement &&
  (isStickyCell(target) || wasSticky(oldValue));

/*
 * Watches one list node: each scroll, and each style Legend List writes as it swaps the stuck header or moves a header.
 * The styles a push writes itself are dropped, so they never call for another push (#2092).
 */
function watchNode(node: Element): () => void {
  const observer = new MutationObserver((records) => {
    if (records.some(movesHeader)) push();
  });

  const stickyCells = stickyCellReader(node);

  const push = (): void => {
    pushStuckHeader(stickyCells());
    observer.takeRecords();
  };

  observer.observe(node, styleChanges);
  node.addEventListener('scroll', push, { passive: true });
  push();

  return (): void => {
    observer.disconnect();
    node.removeEventListener('scroll', push);
  };
}

function scrollNode(list: LegendListRef | null): Element | undefined {
  const node: unknown = list?.getScrollableNode();

  return node instanceof Element ? node : undefined;
}

const stickyNode = (
  list: LegendListRef | null,
  sticky: boolean,
): Element | undefined => (sticky ? scrollNode(list) : undefined);

interface Watched {
  node?: Element;
  stop?: () => void;
}

function rewatch(watched: Watched, node: Element | undefined): Watched {
  watched.stop?.();

  return { node, stop: node && watchNode(node) };
}

// The list's node can arrive after the first draw, so each draw checks it is the one watched.
export function usePushedStickyHeaders(
  list: RefObject<LegendListRef | null>,
  sticky: boolean,
): void {
  const watched = useRef<Watched>({});

  useLayoutEffect(() => {
    const node = stickyNode(list.current, sticky);

    if (watched.current.node !== node)
      watched.current = rewatch(watched.current, node);
  });

  useEffect(() => (): void => watched.current.stop?.(), []);
}
