import { screen, waitFor } from 'storybook/test';

// A file header can mount before Legend List has measured enough content to scroll.
export const changesScroller = (): Promise<HTMLElement> =>
  waitFor(() => {
    const list = screen.getByRole('list', { name: 'Changed files' });

    if (list.scrollHeight <= list.clientHeight + 50)
      throw new Error('Changed files do not scroll');

    return list;
  });

export const drawnHeaders = (): HTMLElement[] =>
  screen.queryAllByRole('button', { name: /^Diff for / });

export const atEnd = (scroller: HTMLElement): boolean =>
  scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

// Both regular and sticky Legend List cells contain layout and paint; recycling can replace one with the other.
export function cellOf(header: HTMLElement): HTMLElement {
  const cell = header.closest<HTMLElement>('[style*="contain:"]');

  if (!cell) throw new Error('A file header is not inside a list cell');

  return cell;
}

export interface HeaderBox {
  path: string;
  top: number;
  bottom: number;
}

// A header's cell, `lift` pixels above where it is drawn now.
export function headerBox(header: HTMLElement, lift = 0): HeaderBox {
  const box = cellOf(header).getBoundingClientRect();

  return {
    path: (header.getAttribute('aria-label') ?? '').replace('Diff for ', ''),
    top: Math.round(box.top - lift),
    bottom: Math.round(box.bottom - lift),
  };
}

// The header boxes on screen, top to bottom.
export function boxesOnScreen(
  scroller: HTMLElement,
  boxOf: (header: HTMLElement) => HeaderBox = headerBox,
): HeaderBox[] {
  const view = scroller.getBoundingClientRect();

  return drawnHeaders()
    .map(boxOf)
    .filter((box) => box.bottom > view.top && box.top < view.bottom)
    .sort((a, b) => a.top - b.top);
}

// Each pair of headers on screen drawn over each other.
export const overlaps = (boxes: HeaderBox[]): string[] =>
  boxes.flatMap((box, index) => {
    const next = boxes[index + 1];

    return next && next.top < box.bottom ? [`${box.path} / ${next.path}`] : [];
  });
