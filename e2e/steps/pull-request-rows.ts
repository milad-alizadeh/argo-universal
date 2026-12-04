import type { JSHandle, Locator, Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { reloadApp, wide } from './frame';
import { startSession } from './live-session';
import { openSession } from './session-switching';
import { framesMatching } from './web-socket-frames';

const ChangesSubscription = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({
    path: z.literal('plugins.slotItems'),
    input: z.object({ slotId: z.literal('argo/session/changes/v1') }),
  }),
});

const DataReply = z.object({
  id: z.number(),
  result: z.object({ type: z.literal('data') }),
});

interface Refresh {
  delay: boolean;
  held: (() => void)[];
  firstRows?: number;
}

const refreshes = new WeakMap<Page, Refresh>();

function connect(route: WebSocketRoute, refresh: Refresh): void {
  const server = route.connectToServer();
  const delayedIds = new Set<number>();

  route.onMessage((message) => {
    if (refresh.delay)
      for (const { id } of framesMatching(message, ChangesSubscription))
        delayedIds.add(id);

    server.send(message);
  });
  server.onMessage((message) => {
    const replies = framesMatching(message, DataReply);

    if (refresh.delay && replies.some(({ id }) => delayedIds.has(id)))
      refresh.held.push(() => route.send(message));
    else route.send(message);
  });
}

const rows = (page: Page): Locator =>
  page
    .getByTestId('session-workbench')
    .getByRole('button', { name: /^Open Change #\d+ on GitHub$/ });

Given(
  'a wide Frame with delayable pull request refreshes',
  async ({ page }) => {
    const refresh: Refresh = { delay: false, held: [] };
    refreshes.set(page, refresh);
    await page.routeWebSocket(/ws:\/\//, (route) => connect(route, refresh));
    await page.setViewportSize(wide);
    await reloadApp(page);
  },
);

When('I visit three other Sessions', async ({ page }) => {
  for (const title of ['No pull requests', 'Review settings', 'Review docs'])
    await startSession(page, title);

  await expect(rows(page)).toHaveCount(0);
});

// Take the row count on the first animation frame that shows the returning Feed.
function firstWorkbench(
  page: Page,
  title: string,
): Promise<JSHandle<{ count: number } | false>> {
  return page.waitForFunction((sessionTitle) => {
    const visibility = { checkOpacity: true, checkVisibilityCSS: true };

    const isShown = (element: Element): boolean =>
      element.checkVisibility(visibility);

    const feeds = [...document.querySelectorAll('[data-testid="feed-scroll"]')];

    const revisited = feeds.find(
      (feed) => isShown(feed) && feed.textContent?.includes(sessionTitle),
    );

    if (!revisited) return false;

    const workbenchRows = document.querySelectorAll(
      '[data-testid="session-workbench"] [aria-label^="Open Change #"]',
    );

    return { count: [...workbenchRows].filter(isShown).length };
  }, title);
}

When(
  'I reopen {string} while its pull request refresh is delayed',
  async ({ page }, title: string) => {
    const refresh = refreshes.get(page);

    if (!refresh)
      throw new Error('The pull request transport was not prepared');

    refresh.delay = true;

    const [firstFrame] = await Promise.all([
      firstWorkbench(page, title),
      openSession(page, title),
    ]);

    const visible = await firstFrame.jsonValue();

    if (!visible) throw new Error('The revisited Session was not visible');

    refresh.firstRows = visible.count;
    await expect.poll(() => refresh.held.length).toBeGreaterThan(0);
  },
);

Then(
  'the Workbench shows {int} pull request rows',
  async ({ page }, count: number): Promise<void> => {
    await expect(rows(page)).toHaveCount(count);
  },
);

Then(
  'the revisited Workbench first shows {int} pull request rows',
  ({ page }, count: number): void => {
    const refresh = refreshes.get(page);

    if (!refresh)
      throw new Error('The pull request transport was not prepared');

    try {
      expect(refresh.firstRows).toBe(count);
    } finally {
      refresh.delay = false;

      for (const release of refresh.held.splice(0)) release();
    }
  },
);
