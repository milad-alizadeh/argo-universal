import { describe, expect, it, vi } from 'vitest';
import type { SheetProps } from './sheet-props';
import type { SheetScreenEntry } from './sheet-screens';
import {
  openingPages,
  pagesFromFirst,
  popScreen,
  pushPage,
  pushScreen,
  settledPages,
  sheetDetents,
  sheetReports,
} from './sheet-state';

type Reported = Pick<SheetProps, 'open' | 'onOpenChange' | 'onClosed'>;

function sheetProps(): Reported {
  return {
    open: true,
    onOpenChange: vi.fn<SheetProps['onOpenChange']>(),
    onClosed: vi.fn<NonNullable<SheetProps['onClosed']>>(),
  };
}

describe('sheet presentation reports', () => {
  it('reports a dismissal once even when the platform reports it twice', () => {
    const props = sheetProps();
    const reports = sheetReports(() => props);
    reports.dismissed();
    reports.dismissed();
    reports.closed();
    reports.closed();
    expect(props.onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(props.onClosed).toHaveBeenCalledTimes(1);
  });

  it('does not turn an answered sheet closing into a dismissal', () => {
    const props = { ...sheetProps(), open: false };
    const reports = sheetReports(() => props);
    reports.dismissed();
    reports.closed();
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(props.onClosed).toHaveBeenCalledTimes(1);
  });
});

describe('sheet pages', () => {
  it('pushes a page once and goes back to the root', () => {
    const pushed = pushScreen(pushScreen([], 'model'), 'model');
    expect(pushed).toEqual(['model']);
    expect(popScreen(pushed)).toEqual([]);
  });

  it('rests a sheet with pages at medium and large unless it names its own', () => {
    expect(sheetDetents({ paged: true })).toEqual(['medium', 'large']);
    expect(sheetDetents({ paged: true, detents: ['large'] })).toEqual([
      'large',
    ]);
    expect(sheetDetents({ paged: false })).toBeUndefined();
  });
});

const page = (name: string): SheetScreenEntry => ({ name, content: null });

describe('the page a sheet opens on', () => {
  it('opens on a page pushed while it opens, with nothing below it', () => {
    const opened = pushPage(openingPages, 'feed');
    expect(opened.path).toEqual([]);
    expect(opened.first).toBe('feed');
  });

  it('pushes a page over the first once the sheet has opened', () => {
    const opened = settledPages(pushPage(openingPages, 'feed'));
    const pushed = pushPage(opened, 'details');
    expect(pushed.path).toEqual(['details']);
    expect(pushed.first).toBe('feed');
  });

  it('opens on its root when nothing is pushed as it opens', () => {
    const pushed = pushPage(settledPages(openingPages), 'model');
    expect(pushed.path).toEqual(['model']);
    expect(pushed.first).toBeUndefined();
  });

  it('leads with the page it opened on', () => {
    const pages = [page('agents'), page('feed')];
    expect(pagesFromFirst(pages, 'feed').map(({ name }) => name)).toEqual([
      'feed',
      'agents',
    ]);
    expect(pagesFromFirst(pages, undefined)).toBe(pages);
  });
});
