import { allowMotion } from '@repo/kit/mocks/reduced-motion';
import { afterAll, beforeEach } from 'vitest';
import { cdp, page, server } from 'vitest/browser';
import { installShardProbe } from './shard-probe';

// The probe wraps requestAnimationFrame and the console and watches every DOM change, so it runs only when diagnosing a failure that shows up in CI alone.
if (import.meta.env.ARGO_SHARD_PROBE === '1') installShardProbe();

const STORY_CLEANUP_TIMEOUT_MS = 90_000;

/*
 * Release memory between story files. Collection can outlast assertions on a loaded runner,
 * so it has a separate cleanup budget. It runs after every file: the JS heap size misses what CanvasKit and
 * WebGL hold outside it, and skipping collection below a heap threshold let CI's pages grow until Chromium closed them.
 * Stories may emulate touch or resize the page; each starts with a mouse and the configured viewport.
 */
afterAll(async () => {
  await cdp().send('HeapProfiler.collectGarbage');
}, STORY_CLEANUP_TIMEOUT_MS);

// A story that resized the page is put back; one that did not leaves the browser's own size alone.
async function restoreViewport(): Promise<void> {
  const { width, height } = server.config.browser.viewport;

  if (window.innerWidth !== width || window.innerHeight !== height)
    await page.viewport(width, height);
}

beforeEach(async ({ task, onTestFailed }) => {
  if (matchMedia('(pointer: coarse)').matches)
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });

  if (matchMedia('(prefers-reduced-motion: reduce)').matches)
    await allowMotion();

  await restoreViewport();
  // Vitest's own failure screenshot finds an unmounted page here, so take it while the story is still up.
  onTestFailed(async () => {
    const name = task.fullTestName.replaceAll(/\W/g, '-');

    try {
      await page.screenshot({ path: `__screenshots__/failures/${name}.png` });
    } catch (error) {
      console.error('No failure screenshot', error);
    }
  });
});
