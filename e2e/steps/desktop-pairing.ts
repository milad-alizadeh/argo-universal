import { realpathSync } from 'node:fs';
import type { Frame, Locator, Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { expect } from '../fixtures';
import { addressBeyondLoopback } from '../network-probe';
import { startOwnServer } from '../own-server';
import { connectOwner, type Owner, watchForDevice } from '../owner';
import { test as base } from './fixtures';
import { expectMessage } from './new-session';

type PairingTarget = {
  owner: Owner;
  port: number;
  unhandled: string[];
};

export const test = base.extend<{ pairingTarget: PairingTarget }>({
  pairingTarget: async ({ page }, use, testInfo) => {
    const server = await startOwnServer(
      testInfo.outputPath('second-server'),
      {},
    );

    const owner = connectOwner(server.serverUrl);
    const unhandled: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('was not handled by any navigator'))
        unhandled.push(message.text());
    });

    try {
      await use({ owner, port: server.port, unhandled });
    } finally {
      owner.close();
      await server.stop();
    }
  },
});

const { Then, When } = createBdd(test);

const sessionsUrl = 'app://app/sessions';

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

async function submit(page: Page, input: PairingInput): Promise<void> {
  await submitCode(page, input);
  const { address } = input;
  await expect(
    page.getByText('Could not connect', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`Could not connect to ws://${address}/channel`, {
      exact: false,
    }),
  ).toBeVisible();
}

async function submitCode(
  page: Page,
  { ticket, address }: PairingInput,
): Promise<void> {
  await page.getByLabel('Code', { exact: true }).fill(ticket);
  await page.getByLabel('Address', { exact: true }).fill(address);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
}

async function approvePairing(
  owner: Owner,
  ask: () => Promise<void>,
): Promise<void> {
  const asking = await watchForDevice(owner);

  try {
    await ask();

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
  async ({ page, pairingTarget: { owner, port, unhandled } }) => {
    const retry = await submitToUnavailableServer(page, owner, port);

    await owner.client.network.setLocalAccess.mutate({ enabled: true });
    await approvePairing(owner, () => retry.click());
    await expect(page).toHaveURL(sessionsUrl);
    expect(unhandled).toEqual([]);
  },
);

Then(
  "I can choose each Server's Project after switching Servers in New Session",
  async ({ page, app, pairingTarget: { owner } }) => {
    const [pairedProject] = await owner.client.project.list.query();

    if (!pairedProject) throw new Error('The paired Server has no Project');

    await openSeededNewSession(page, pairedProject.id);
    await verifyServerSwitches(
      page,
      realpathSync(app.projectPath),
      pairedProject.path,
    );
  },
);

async function openSeededNewSession(
  page: Page,
  projectId: string,
): Promise<void> {
  const seed = 'Draft for the paired Server';

  const params = new URLSearchParams({ projectId, draft: seed });

  await page.goto(`${sessionsUrl}/new?${params}`);
  await expectMessage(page, seed);
}

async function verifyServerSwitches(
  page: Page,
  ownProjectPath: string,
  pairedProjectPath: string,
): Promise<void> {
  const paths: string[] = [];

  const recordPath = (frame: Frame): void => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname);
  };

  page.on('framenavigated', recordPath);

  try {
    await chooseProjectAfterSwitchingServer(page, ownProjectPath);
    await expectMessage(page, '');
    await chooseProjectAfterSwitchingServer(page, pairedProjectPath);
    expect(paths).not.toContain('/sessions');
  } finally {
    page.off('framenavigated', recordPath);
  }
}

async function chooseProjectAfterSwitchingServer(
  page: Page,
  projectPath: string,
): Promise<void> {
  await page.getByRole('button', { name: /^Server: / }).click();
  await page.getByRole('radio', { checked: false }).click();
  const project = page.getByRole('button', { name: /^Project: / });

  await project.click();
  await page
    .getByRole('radio')
    .filter({ has: page.getByText(projectPath, { exact: true }) })
    .click();
  await expect(page).toHaveURL(`${sessionsUrl}/new`);
}

When(
  'I pair again with the shown Server after it unpairs this App',
  async ({ page, pairingTarget: { owner, port } }) => {
    await pairAgain(page, owner, port);
  },
);

Then('the pairing page is gone when I reopen Settings', async ({ page }) => {
  await expect(page).toHaveURL(sessionsUrl);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL('app://app/settings/accounts');
});

When(
  'I show both Servers in turn and unpair the shown Server',
  async ({ page, pairingTarget: { owner } }) => {
    await showAndUnpair(page, owner);
  },
);

Then(
  'the App has handled each navigation action',
  async ({ pairingTarget: { unhandled } }) => {
    expect(unhandled).toEqual([]);
  },
);

async function pairAgain(
  page: Page,
  owner: Owner,
  port: number,
): Promise<void> {
  const device = (await owner.client.devices.list.query()).find(
    ({ serverDevice }) => !serverDevice,
  );

  expect(device?.platform).toBe('macos');

  if (!device) throw new Error('The Server did not register the desktop App');

  const { invite } = await owner.client.pairing.mint.mutate();
  await owner.client.devices.unpair.mutate({ deviceId: device.id });

  const detail = `app://app/settings/servers/${invite.key}`;
  await page.goto(detail);
  await page.getByRole('button', { name: 'Pair again', exact: true }).click();
  const host = await addressBeyondLoopback(port);
  await approvePairing(owner, () =>
    submitCode(page, { address: `${host}:${port}`, ticket: invite.ticket }),
  );
}

async function showAndUnpair(page: Page, owner: Owner): Promise<void> {
  const { publicKey } = await owner.client.devices.serverKey.query();
  const detail = `app://app/settings/servers/${publicKey}`;

  await showServer(page, 'app://app/settings/servers/server-device');
  await showServer(page, detail);

  await page.goto(detail);
  await page.getByRole('button', { name: 'Unpair', exact: true }).click();
  await page
    .getByRole('dialog', { name: /^Unpair/ })
    .getByRole('button', { name: 'Unpair', exact: true })
    .click();
  await expect(page).toHaveURL(sessionsUrl);
}

async function showServer(page: Page, detail: string): Promise<void> {
  await page.goto(detail);
  await page
    .getByRole('button', { name: 'Show its Sessions', exact: true })
    .click();
  await expect(page).toHaveURL(sessionsUrl);
}
