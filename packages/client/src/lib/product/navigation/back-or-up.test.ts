import { describe, expect, it } from 'vitest';
import { backOrUp, type PageHistory } from './back-or-up';

function pressed(below: boolean, hasUp = true): string[] {
  const steps: string[] = [];

  const history: PageHistory = {
    canGoBack: () => below,
    back: () => void steps.push('back'),
  };

  const up = (): void => void steps.push('up');

  backOrUp(history, hasUp ? up : null);

  return steps;
}

describe('backOrUp', () => {
  it('goes back when a page is below the shown one', () => {
    expect(pressed(true)).toEqual(['back']);
  });

  it('goes up to the section list when nothing is below, as after a link or a reload', () => {
    expect(pressed(false)).toEqual(['up']);
  });

  it('stays on a list, which has nothing below and no way up', () => {
    expect(pressed(false, false)).toEqual([]);
  });
});
