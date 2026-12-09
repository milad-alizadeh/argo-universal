import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mirrors track-scroll-fade.web.ts so coalescing behaviour stays pinned.
function coalesceOnAnimationFrame(callback: () => void): () => void {
  let scheduled = false;

  return () => {
    if (scheduled) return;

    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      callback();
    });
  };
}

describe('coalesceOnAnimationFrame', () => {
  const pending: FrameRequestCallback[] = [];

  beforeEach(() => {
    pending.length = 0;
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
      pending.push(frame);

      return pending.length;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('runs the callback once when invoked many times in one frame', () => {
    const callback = vi.fn<() => void>();
    const run = coalesceOnAnimationFrame(callback);

    run();
    run();
    run();

    for (const frame of pending) frame(0);

    expect(callback).toHaveBeenCalledOnce();
  });
});
