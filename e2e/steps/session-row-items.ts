import {
  type Locator,
  type Page,
  test,
  type WebSocketRoute,
} from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { reloadApp, wide } from './frame';
import { sessionRow } from './live-session';
import { navigation } from './plugins';
import { framesMatching } from './web-socket-frames';

// The row's press and its Plugin items' links, side by side: a link is never inside the row's button.
const sessionRowParts = (page: Page, title: string): Locator =>
  sessionRow(page, title).locator('xpath=..');

// A Plugin item with a page is a link beside the Session row's press, named by its text and its Plugin.
const sessionRowItem = (page: Page, title: string, text: string): Locator =>
  sessionRowParts(page, title).getByRole('link', {
    name: new RegExp(`^${text}, `),
  });

Then(
  'the Session row {string} shows the Plugin item {string}',
  async ({ page }, title: string, text: string): Promise<void> => {
    await expect(sessionRowItem(page, title, text)).toBeVisible();
  },
);

Then(
  'the Session row {string} shows the Plugin item {string} at the end of the list',
  async ({ page }, title: string, text: string): Promise<void> => {
    const scroll = page.getByTestId('sessions-scroll');
    const item = sessionRowItem(page, title, text);

    // Plugin items make rows taller. Keep scrolling to the end as the visible rows grow.
    await expect(async () => {
      await scroll.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await expect(item).toBeInViewport({ timeout: 100 });
    }).toPass({ timeout: 5_000 });
    await expect(item).toBeVisible();
  },
);

Then(
  'the Session row {string} keeps {string} during a Server restart',
  async ({ app, page }, title: string, text: string): Promise<void> => {
    await app.restartEngine(async () => {
      await expect(
        page
          .getByText(/^(Reconnecting…|Can't reach .+)$/)
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: 20_000 });
      await expect(sessionRowItem(page, title, text)).toBeVisible();
    });
  },
);

When(
  'I press the Plugin item {string} on the Session row {string}',
  async ({ page }, text: string, title: string): Promise<void> => {
    await sessionRowItem(page, title, text).click();
  },
);

const SessionRowSubscription = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({
    path: z.literal('plugins.slotItems'),
    input: z.object({ slotId: z.literal('argo/session/row/v1') }),
  }),
});

const Reply = z.object({
  id: z.number(),
  result: z.object({ type: z.literal('data'), data: z.unknown() }),
});

interface RowReplies {
  hold: boolean;
  held: ((empty: boolean) => void)[];
}

const rowReplies = new WeakMap<Page, RowReplies>();

function delayRows(route: WebSocketRoute, replies: RowReplies): void {
  const server = route.connectToServer();
  const subscriptions = new Set<number>();

  route.onMessage((message) => {
    for (const { id } of framesMatching(message, SessionRowSubscription))
      subscriptions.add(id);

    server.send(message);
  });
  server.onMessage((message) => {
    const reply = framesMatching(message, Reply).find(({ id }) =>
      subscriptions.has(id),
    );

    if (reply && replies.hold) {
      replies.held.push((empty) =>
        route.send(
          empty
            ? JSON.stringify({
                ...reply,
                result: { ...reply.result, data: {} },
              })
            : message,
        ),
      );

      return;
    }

    route.send(message);
  });
}

Given('a wide Frame with delayable Session row answers', async ({ page }) => {
  const replies = { hold: false, held: [] };
  rowReplies.set(page, replies);
  await page.routeWebSocket(/ws:\/\//, (route) => delayRows(route, replies));
  await page.setViewportSize(wide);
  await reloadApp(page);
});

function heldRows(page: Page): RowReplies {
  const replies = rowReplies.get(page);

  if (!replies) throw new Error('The Session row transport was not prepared');

  return replies;
}

When('I return to Sessions while the row answer is held', async ({ page }) => {
  const replies = heldRows(page);
  replies.hold = true;
  await navigation(page).then((sections) =>
    sections.getByRole('button', { name: 'Sessions', exact: true }).click(),
  );
  await expect.poll(() => replies.held.length).toBeGreaterThan(0);
});

Then(
  'the revisited Session row {string} already shows {string}',
  async ({ page }, title: string, text: string): Promise<void> => {
    const row = sessionRowParts(page, title);

    await row.screenshot({
      path: test.info().outputPath('session-row-held.png'),
    });
    await expect(sessionRowItem(page, title, text)).toBeVisible();
  },
);

When('the Server replies with no Session row items', ({ page }): void => {
  const replies = heldRows(page);
  replies.hold = false;

  for (const release of replies.held.splice(0)) release(true);
});

Then(
  'the Session row {string} no longer shows the Plugin item {string}',
  async ({ page }, title: string, text: string): Promise<void> => {
    await expect(sessionRowItem(page, title, text)).toBeHidden();
    await sessionRowParts(page, title).screenshot({
      path: test.info().outputPath('session-row-cleared.png'),
    });
  },
);

When('I hold the Session row answers', ({ page }): void => {
  heldRows(page).hold = true;
});

Then('the Server has sent a held Session row answer', async ({ page }) => {
  await expect.poll(() => heldRows(page).held.length).toBeGreaterThan(0);
});
