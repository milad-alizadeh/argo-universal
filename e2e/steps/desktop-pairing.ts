import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { addressBeyondLoopback } from '../network-probe';
import { startOwnServer } from '../own-server';
import { connectOwner, type Owner, watchForDevice } from '../owner';
import { test, Then, When } from './fixtures';

const addServer = (page: Page): Locator =>
  page.getByRole('button', { name: 'Add a Server', exact: true });

When(
  'I open {string} from the desktop Servers page',
  async ({ page }, row: string) => {
    await page.goto(new URL('/settings/servers', page.url()).href);
    await page.getByRole('button', { name: row, exact: true }).click();
    await expect(page.getByText('Enter code', { exact: true })).toBeVisible();
  },
);

When('I go Back from Enter code', async ({ page }) => {
  await page.getByRole('button', { name: 'Back', exact: true }).click();
});

Then('I see the desktop Servers page again', async ({ page }) => {
  await expect(page).toHaveURL('app://app/settings/servers');
  await expect(addServer(page)).toBeVisible();
});

async function submitToUnavailableServer(
  page: Page,
  owner: Owner,
  port: number,
): Promise<Locator> {
  const network = owner.client.network.setLocalAccess;

  await network.mutate({ enabled: true });

  const host = await addressBeyondLoopback(port);
  const { invite } = await owner.client.pairing.mint.mutate();

  await network.mutate({ enabled: false });
  await submit(page, { ticket: invite.ticket, address: `${host}:${port}` });

  return page.getByRole('button', { name: 'Retry', exact: true });
}

interface PairingInput {
  ticket: string;
  address: string;
}

async function submit(
  page: Page,
  { ticket, address }: PairingInput,
): Promise<void> {
  await page.getByLabel('Code', { exact: true }).fill(ticket);
  await page.getByLabel('Address', { exact: true }).fill(address);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(
    page.getByText('Could not connect', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`Could not connect to ws://${address}/channel`, {
      exact: false,
    }),
  ).toBeVisible();
}

async function approveRetry(owner: Owner, retry: Locator): Promise<void> {
  await owner.client.network.setLocalAccess.mutate({ enabled: true });

  const asking = await watchForDevice(owner);

  try {
    await retry.click();

    const registration = await asking.first;

    await owner.client.pairing.allow.mutate({
      deviceId: registration.deviceId,
    });
  } finally {
    asking.stop();
  }
}

Then(
  'I can pair with a second Server by address after a connection failure',
  async ({ page }) => {
    const server = await startOwnServer(
      test.info().outputPath('second-server'),
      {},
    );

    const owner = connectOwner(server.serverUrl);

    try {
      const retry = await submitToUnavailableServer(page, owner, server.port);

      await approveRetry(owner, retry);
      await expect(page).toHaveURL('app://app/sessions');
      await expect(owner.client.devices.list.query()).resolves.toContainEqual(
        expect.objectContaining({ platform: 'macos', serverDevice: false }),
      );
    } finally {
      owner.close();
      await server.stop();
    }
  },
);
