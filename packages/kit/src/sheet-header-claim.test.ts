import { describe, expect, it, vi } from 'vitest';
import { headerClaims } from './sheet-header-claim';

describe('a sheet page taking its header back', () => {
  it('floats the header while a scroller starts at the top', () => {
    const onClaimed = vi.fn<(claimed: boolean) => void>();
    const claims = headerClaims(onClaimed);
    claims.claim('list', true);
    expect(onClaimed).toHaveBeenLastCalledWith(true);
  });

  it('keeps the header inset when text sits above the scroller', () => {
    const onClaimed = vi.fn<(claimed: boolean) => void>();
    const claims = headerClaims(onClaimed);
    claims.claim('feed', false);
    expect(onClaimed).toHaveBeenLastCalledWith(false);
  });

  it('gives the header back once its last scroller at the top leaves', () => {
    const onClaimed = vi.fn<(claimed: boolean) => void>();
    const claims = headerClaims(onClaimed);
    claims.claim('list', true);
    claims.claim('search', true);
    claims.claim('list', false);
    expect(onClaimed).toHaveBeenLastCalledWith(true);
    claims.claim('search', false);
    expect(onClaimed).toHaveBeenLastCalledWith(false);
  });
});
