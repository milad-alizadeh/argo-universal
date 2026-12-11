import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';

const storageKey = 'inspector-width';

const savedWidth = 520;

const divider = (page: Page): Locator =>
  page.getByRole('separator', { name: 'Resize Inspector' });

const drags = new WeakMap<Page, number>();

Given(
  'Inspector width storage contains a width saved by an older App',
  async ({ page }) => {
    await page.addInitScript(
      ({ storageKey, savedWidth }) => {
        const original: Storage['setItem'] | undefined =
          Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')?.value;

        if (typeof original !== 'function')
          throw new Error('The browser has no Storage.setItem method');

        if (localStorage.getItem(storageKey) === null)
          localStorage.setItem(
            storageKey,
            JSON.stringify({ width: savedWidth }),
          );

        Storage.prototype.setItem = function (key, value): void {
          original.call(this, key, value);

          if (key !== storageKey || this !== localStorage) return;

          const countKey = `${storageKey}-writes`;
          sessionStorage.setItem(
            countKey,
            String(Number(sessionStorage.getItem(countKey)) + 1),
          );
        };
      },
      { storageKey, savedWidth },
    );
  },
);

Then(
  'the Inspector opens at the width saved by the older App',
  async ({ page }) => {
    await expect(divider(page)).toHaveAttribute(
      'aria-valuenow',
      String(savedWidth),
    );
  },
);

When('I drag the Inspector divider without releasing it', async ({ page }) => {
  const box = await divider(page).boundingBox();

  if (!box) throw new Error('The Inspector divider is not visible');

  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y, { steps: 8 });

  drags.set(page, savedWidth + 80);
});

const writes = (page: Page): Promise<number> =>
  page.evaluate(
    (key) => Number(sessionStorage.getItem(`${key}-writes`)),
    storageKey,
  );

const draggedWidth = (page: Page): Promise<void> =>
  expect(divider(page)).toHaveAttribute(
    'aria-valuenow',
    String(drags.get(page)),
  );

Then('the Inspector follows the drag without saving it', async ({ page }) => {
  await draggedWidth(page);
  expect(await writes(page)).toBe(0);
});

When('I release the Inspector divider', async ({ page }) => {
  await page.mouse.up();
});

Then('the Frame saves the dragged width once', async ({ page }) => {
  await expect.poll(() => writes(page)).toBe(1);
});

Then('the Inspector uses the dragged width', async ({ page }) => {
  await draggedWidth(page);
});
