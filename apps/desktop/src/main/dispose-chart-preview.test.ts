import { EventEmitter } from 'node:events';
import { expect, it, type Mock, vi } from 'vitest';
import { disposeChartPreview } from './dispose-chart-preview';

type ContentsFixture = EventEmitter & {
  close: Mock<() => void>;
  isDestroyed(): boolean;
};

type HostFixture = {
  destroy: Mock<() => void>;
  isDestroyed(): boolean;
};

const previewContents = (destroyed: boolean): ContentsFixture =>
  Object.assign(new EventEmitter(), {
    close: vi.fn<() => void>(),
    isDestroyed: (): boolean => destroyed,
  });

const previewHost = (destroyed: boolean): HostFixture => ({
  destroy: vi.fn<() => void>(),
  isDestroyed: (): boolean => destroyed,
});

it('skips closing already-destroyed WebContents and destroys the host', async () => {
  const contents = previewContents(true);

  const host = previewHost(false);

  await disposeChartPreview(host, contents);

  expect(contents.close).not.toHaveBeenCalled();
  expect(host.destroy).toHaveBeenCalledOnce();
});

it('stops waiting and removes the listener if destruction is never reported', async () => {
  const contents = previewContents(false);

  const host = previewHost(true);

  await disposeChartPreview(host, contents);

  expect(contents.close).toHaveBeenCalledOnce();
  expect(host.destroy).not.toHaveBeenCalled();
  expect(contents.listenerCount('destroyed')).toBe(0);
});
