import type { Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { expect } from '../fixtures';
import { connectOwner, type Owner } from '../owner';
import { serverTab, startServerSession, test } from './desktop-pairing';

const { Given, Then, When } = createBdd(test);

async function startUnread(owner: Owner, title: string): Promise<void> {
  const sessionId = await startServerSession(owner, title);

  await expect
    .poll(async () => {
      const { sessions } = await owner.client.session.list.query({
        archived: false,
      });

      return sessions.find((session) => session.sessionId === sessionId)
        ?.status;
    })
    .toBe('unread');
}

// Leave the Feed closed so a Turn can end Unread on either Server.
Given(
  'a second Server with an Unread Session named {string}',
  async ({ pairingTarget: { owner } }, title: string) =>
    startUnread(owner, title),
);

Given(
  'an Unread Session named {string} on This computer',
  async ({ app }, title: string) => {
    const owner = connectOwner(app.httpUrl.replace(/^http/, 'ws'));

    try {
      await startUnread(owner, title);
    } finally {
      owner.close();
    }
  },
);

const selected = 'aria-selected';

Then(
  'This computer is selected and only the second Server tab shows attention',
  async ({ page }) => {
    const own = serverTab(page, true);
    const paired = serverTab(page, false);
    await expect(own).toHaveAttribute(selected, 'true');
    await expect(own).toHaveAccessibleName('This computer, Connected');
    await expect(paired).toHaveAccessibleName(/, Connected, Needs attention$/);
    await expect(
      paired.getByTestId('server-tab-attention').first(),
    ).toBeVisible();
    await expect(own.getByTestId('server-tab-attention')).toHaveCount(0);
  },
);

const checkSessionsRail = (page: Page, total: number): Promise<void> =>
  expect(
    page.getByLabel(
      total === 1
        ? '1 Session needs attention'
        : `${total} Sessions need attention`,
      { exact: true },
    ),
  ).toHaveText(String(total));

Then(
  'the Sessions rail totals {int} across Servers',
  async ({ page }, total: number) => checkSessionsRail(page, total),
);

Then(
  'the Sessions rail totals {int} across Servers with either tab selected',
  async ({ page }, total: number) => {
    for (const own of [true, false]) {
      const tab = serverTab(page, own);
      await tab.click();
      await expect(tab).toHaveAttribute(selected, 'true');
      await checkSessionsRail(page, total);
    }
  },
);

When('I go Back in the desktop window', async ({ page }) => {
  await page.goBack();
});

When('I reload in the desktop window', async ({ page }) => {
  await page.reload();
});
