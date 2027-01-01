import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { Then, When } from './fixtures';
import { navigation } from './plugins';

// A wide Settings keeps the list page behind the server's own, so each value is read from its row on the page.
const row = (page: Page, name: string): ReturnType<Page['getByRole']> =>
  page.getByRole('group', { name, exact: true });

const connect = (page: Page): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name: 'Connect', exact: true });

When('I open Sentry in the MCP servers settings', async ({ page }) => {
  await (
    await navigation(page)
  )
    .getByRole('button', { name: 'Settings', exact: true })
    .click();
  await page.getByRole('link', { name: 'MCP servers', exact: true }).click();
  await page.getByRole('link', { name: 'Sentry, Not connected' }).click();
});

Then('Sentry is not connected', async ({ page }) => {
  await expect(page).toHaveURL(/\/settings\/mcp-servers\/sentry$/);
  await expect(row(page, 'Status, Not connected')).toBeVisible();
  await expect(connect(page)).toBeVisible();
});

When('I connect Sentry', async ({ page }) => {
  await connect(page).click();
});

Then('Sentry is connected as {string}', async ({ page }, account: string) => {
  await expect(row(page, 'Status, Connected')).toBeVisible();
  await expect(row(page, `Account, ${account}`)).toBeVisible();
});

When('I disconnect Sentry', async ({ page }) => {
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Disconnect Sentry?' })
    .getByRole('button', { name: 'Disconnect', exact: true })
    .click();
});

Then(
  'Sentry is disconnected and confirmed it revoked the sign-in',
  async ({ page }) => {
    await expect(connect(page)).toBeVisible();
    await expect(page.getByText(/confirmed it revoked/)).toBeVisible();
  },
);
