import { cdp } from 'vitest/browser';
import { nextFrames } from '#mocks/next-frames';

const motionFeature = 'prefers-reduced-motion';

const reducedMotionQuery = `(${motionFeature}: reduce)`;

const stalledAfterMs = 10_000;

/*
 * Resolves once the page's own media query says what was asked, which can trail the DevTools reply. No deadline, as in
 * `story-layout`: a page that never agrees ends at the test's own timeout, and a warning says what it waits for.
 */
async function untilPageReports(reduced: boolean): Promise<void> {
  const stalled = setTimeout(() => {
    console.warn(
      `Still waiting for ${reducedMotionQuery} to be ${String(reduced)}.`,
    );
  }, stalledAfterMs);

  while (matchMedia(reducedMotionQuery).matches !== reduced) {
    await nextFrames();
  }

  clearTimeout(stalled);
}

async function setMotionPreference(
  value?: 'reduce' | 'no-preference',
): Promise<void> {
  await cdp().send('Emulation.setEmulatedMedia', {
    features: value ? [{ name: motionFeature, value }] : [],
  });
  await untilPageReports(value === 'reduce');
}

/*
 * The browser prefers reduced motion for one story, and no longer once it ends: use as `beforeEach: reduceMotion`.
 * Reanimated reads the preference once, when its module loads, so the next story file in the same page
 * would load with it still on if this returned before the page saw it end, and its sweeps and glints would not draw.
 */
export async function reduceMotion(): Promise<() => Promise<void>> {
  await setMotionPreference('reduce');

  return () => setMotionPreference();
}

// Browser stories start with motion enabled. A story can opt into reduced motion for its own run.
export function allowMotion(): Promise<void> {
  return setMotionPreference('no-preference');
}
