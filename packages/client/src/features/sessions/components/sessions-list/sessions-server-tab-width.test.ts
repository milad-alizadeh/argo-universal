import { expect, it } from 'vitest';
import { serverTabMaxWidth } from './sessions-server-tab-width';

it('keeps a second Server tab with its trailing attention dot visible on a phone', () => {
  const viewportWidth = 402;
  const leftInset = 8;
  const intrinsicTabWidth = 212;

  const tabWidth = Math.min(
    intrinsicTabWidth,
    serverTabMaxWidth(viewportWidth, 2) ?? intrinsicTabWidth,
  );

  expect(leftInset + tabWidth * 2).toBeLessThanOrEqual(viewportWidth);
});

it('leaves three Server tabs free to scroll at their intrinsic widths', () => {
  expect(serverTabMaxWidth(402, 3)).toBeUndefined();
});
