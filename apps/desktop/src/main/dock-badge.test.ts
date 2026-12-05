import { expect, it, vi } from 'vitest';
import { createDockBadgeState } from './dock-badge-state';

it('shows the renderer total until it closes, including an explicit zero', () => {
  const write = vi.fn<(badge: string) => void>();
  const badge = createDockBadgeState(write);

  badge.own(1);
  badge.renderer(2);
  expect(write).toHaveBeenLastCalledWith('2');

  badge.own(3);
  expect(write).toHaveBeenLastCalledWith('2');

  badge.renderer(0);
  expect(write).toHaveBeenLastCalledWith('');

  badge.rendererGone();
  expect(write).toHaveBeenLastCalledWith('3');
});
