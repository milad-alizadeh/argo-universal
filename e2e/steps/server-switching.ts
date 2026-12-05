import { expect } from '../fixtures';
import { openInTab } from './desktop-pairing';
import { When, Then } from './fixtures';

const switches = 8;

// Each switch changes Server, so the App pushes a page for it, as it does for each switch Back can undo.
When(
  'I switch Servers eight times between {string} and {string}',
  async ({ page }, own: string, second: string) => {
    for (let turn = 0; turn < switches; turn++) {
      const ownTurn = turn % 2 === 0;

      await openInTab(page, ownTurn ? own : second, ownTurn);
    }
  },
);

// Every Feed the App has mounted, shown or not: each one is a live list with its own timers.
Then('at most {int} Feeds are mounted', async ({ page }, most: number) => {
  await expect
    .poll(() => page.getByTestId('feed-scroll').count())
    .toBeLessThanOrEqual(most);
});
