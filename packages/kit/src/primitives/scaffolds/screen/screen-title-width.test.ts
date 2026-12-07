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

  it('leaves an iPhone title the bar less its edges and the wider side’s items, twice', () => {
    expect(toolbarTitleWidth('ios', 402, 2)).toBe(402 - 2 * (16 + 2 * 44));
  });

  it('leaves an Android title the bar less its edges, the leading button and the trailing items', () => {
    expect(toolbarTitleWidth('android', 412, 2)).toBe(412 - 32 - 3 * 48);
  });

  it('keeps the start of the name on a crowded bar', () => {
    expect(toolbarTitleWidth('android', 360, 8)).toBe(96);
  });
});
