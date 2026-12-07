import { describe, expect, it, vi } from 'vitest';
import { headerClaims } from './sheet-header-claim';

const onClaimed = (): ReturnType<typeof vi.fn<(claimed: boolean) => void>> =>
  vi.fn<(claimed: boolean) => void>();

describe('a sheet page taking its header back', () => {
  it('floats the header while a scroller starts at the top', () => {
    const claimed = onClaimed();
    headerClaims(claimed).claim('list', 0);
    expect(claimed).toHaveBeenLastCalledWith(true);
  });

  it('keeps the header inset when text sits above the scroller', () => {
    const claimed = onClaimed();
    headerClaims(claimed).claim('feed', 22);
    expect(claimed).toHaveBeenLastCalledWith(false);
  });

  it('gives the header back once its last scroller at the top leaves', () => {
    const claimed = onClaimed();
    const claims = headerClaims(claimed);
    claims.claim('list', 0);
    claims.claim('search', 0);
    claims.release('list');
    expect(claimed).toHaveBeenLastCalledWith(true);
    claims.release('search');
    expect(claimed).toHaveBeenLastCalledWith(false);
  });

  it('lets a scroller lead a page the kit insets from its padded top', () => {
    const claimed = onClaimed();
    const claims = headerClaims(claimed, 16);
    claims.claim('fields', 16);
    expect(claimed).toHaveBeenLastCalledWith(true);
    claims.claim('fields', 40);
    expect(claimed).toHaveBeenLastCalledWith(false);
  });
});
