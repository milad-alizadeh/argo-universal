import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { openInTab } from './desktop-pairing';
import { When, Then } from './fixtures';

// Each switch changes Server, so the App pushes a page for it, as it does for each switch Back can undo.
When(
  'I switch Servers {int} times between {string}',
  async ({ page }, times: number, titles: string) => {
    const [own = '', second = ''] = titles.split(' and ');

    for (let turn = 0; turn < times; turn++) {
      const ownTurn = turn % 2 === 0;

      await openInTab(page, ownTurn ? own : second, ownTurn);
    }
  },
);

/*
 * Every Feed the App has mounted, shown or not: each one is a live list with its own timers, which only a count of
 * the lists can show. The shown page and the one Back returns to hold one each.
 */
Then('at most {int} Feeds are mounted', async ({ page }, most: number) => {
  await expect
    .poll(() => page.getByTestId('feed-scroll').count())
    .toBeLessThanOrEqual(most);
});

// Drawn as a person sees it: a page kept laid out for Back is see-through or hidden, and draws no Feed.
const drawnFeeds = (page: Page): Promise<number> =>
  page.getByTestId('feed-scroll').evaluateAll(
    (feeds) =>
      feeds.filter((feed) =>
        feed.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }),
      ).length,
  );

Then('only the shown Session draws its Feed', async ({ page }) => {
  await expect.poll(() => drawnFeeds(page)).toBe(1);
});
