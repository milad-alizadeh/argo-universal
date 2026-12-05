import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '../fixtures';
import { checkoutPath } from './archive';
import { greetingDiffRelay, releaseGreetingDiffs } from './changed-diff-cursor';
import { greetingDiff, greetingHeader, openInspector } from './changed-files';
import { changedFileCursors } from './checkout-reads';
import { Then, When } from './fixtures';

const numberedFile = (index: number): string =>
  `module-${String(index).padStart(2, '0')}.txt`;

When(
  '{int} files are added to the Checkout',
  async ({ app }, count: number) => {
    const checkout = checkoutPath(app);

    await Promise.all(
      Array.from({ length: count }, (_, index) =>
        writeFile(
          path.join(checkout, numberedFile(index + 1)),
          `Change ${index + 1}\n`,
        ),
      ),
    );
  },
);

When(
  'I open the Changes Inspector for {int} files',
  async ({ page }, count: number) => openInspector(page, count),
);

Then(
  'the last changed file appears from the next Server page',
  async ({ page }) => {
    const list = greetingDiff(page);

    const last = list.getByRole('button', {
      name: `Diff for ${numberedFile(64)}`,
      exact: true,
    });

    await expect(greetingHeader(page)).toBeVisible();

    await expect(async () => {
      await list.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await expect(last).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });

    // The list can request its continuation on mount when its estimated end is near.
    const cursors = changedFileCursors(page);

    expect(cursors).toContain(0);
    expect(cursors).toContain(50);
    await expect(page.getByText('0/65 viewed', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('progressbar', { name: 'Loading more changes' }),
    ).toHaveCount(0);
  },
);

Then('the header waits for the first greeting diff', async ({ page }) => {
  const relay = greetingDiffRelay(page);
  await expect.poll(() => relay.held.length).toBe(1);
  await expect(
    page.getByRole('progressbar', { name: 'Loading more changes' }),
  ).toBeVisible();
  await expect(greetingHeader(page)).toHaveCount(0);

  releaseGreetingDiffs(relay);
  await expect(greetingHeader(page)).toBeVisible();
  await expect(
    greetingDiff(page).getByText('Hello Argo', { exact: true }),
  ).toBeVisible();
});
