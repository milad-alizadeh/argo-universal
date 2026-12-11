import { When } from './fixtures';

// The web's AppState follows the page's visibility, as a desktop window does when it is minimized or covered.
function setPageHidden(hidden: boolean): void {
  if (hidden)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
  else Reflect.deleteProperty(document, 'visibilityState');

  document.dispatchEvent(new Event('visibilitychange'));
}

// Two frames let the App commit what it does on going to the background before it returns.
const twoFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });

When(
  'the App goes to the background and comes back',
  async ({ page }): Promise<void> => {
    await page.evaluate(setPageHidden, true);
    await page.evaluate(twoFrames);
    await page.evaluate(setPageHidden, false);
  },
);
