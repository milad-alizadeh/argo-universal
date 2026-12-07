import { describe, expect, it } from 'vitest';
import { toolbarTitleWidth } from './screen-title-width';

describe('a phone header title’s room', () => {
  it('narrows as the bar gains items, so the title never reaches them', () => {
    const one = toolbarTitleWidth('ios', 402, 1);
    const three = toolbarTitleWidth('ios', 402, 3);

    expect(three).toBeLessThan(one);
    expect(one).toBeLessThan(402);
  });

  it('keeps clear of the wider side on both sides of a centred iOS title', () => {
    expect(toolbarTitleWidth('ios', 402, 0)).toBe(
      toolbarTitleWidth('ios', 402, 1),
    );
  });

  it('keeps the start of the name on a crowded bar', () => {
    expect(toolbarTitleWidth('android', 360, 8)).toBeGreaterThan(0);
  });
});
