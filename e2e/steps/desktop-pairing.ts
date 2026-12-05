import type { Locator, Page, TestInfo } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { watchSessionOpenErrors } from '../desktop/session-open-errors';
import { expect } from '../fixtures';
import { addressBeyondLoopback } from '../network-probe';
import { startOwnServer } from '../own-server';
import { connectOwner, type Owner, watchForDevice } from '../owner';
import { test as base } from './fixtures';
import { agentId } from './scenario-agents';
import { openSession } from './session-switching';

type PairingTarget = {
  owner: Owner;
  port: number;
  unhandled: string[];
  // What the page threw and did not catch, such as a CancelledError.
  thrown: string[];
};

export const test = base.extend<{ pairingTarget: PairingTarget }>({
  pairingTarget: async ({ page, mockAgents }, use, testInfo) => {
    const server = await startOwnServer(
      testInfo.outputPath('second-server'),
      mockAgents,
    );

    const owner = connectOwner(server.serverUrl);
    const unhandled: string[] = [];
    const thrown: string[] = [];
    watchNavigation(page, { thrown, unhandled });

    try {
      await use({ owner, port: server.port, unhandled, thrown });
    } finally {
      owner.close();
      await server.stop();

      if (thrown.length) await attachAppErrors(testInfo, thrown);
    }
  },
});

function watchNavigation(
  page: Page,
  { thrown, unhandled }: Pick<PairingTarget, 'thrown' | 'unhandled'>,
): void {
  page.on('pageerror', (error) =>
    thrown.push(`${error.name}: ${error.message}`),
  );
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Uncaught'))
      thrown.push(message.text());

    if (message.text().includes('was not handled by any navigator'))
      unhandled.push(message.text());
  });
}

function attachAppErrors(testInfo: TestInfo, thrown: string[]): Promise<void> {
  return testInfo.attach('Desktop App errors', {
    body: thrown.join('\n'),
    contentType: 'text/plain',
  });
}

const { Given, Then, When } = createBdd(test);

export const sessionsUrl = 'app://app/sessions';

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

async function startServerSession(
  owner: Owner,
  title: string,
  agent = 1,
): Promise<string> {
  const [project] = await owner.client.project.list.query({});

  if (!project) throw new Error('The Server has no Project');

  const { sessionId } = await owner.client.session.new.mutate({
    projectId: project.id,
    agent: agentId(agent),
    checkout: { type: 'main' },
    configOptions: [],
    prompt: [{ type: 'text', text: title }],
  });

  return sessionId;
}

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

Given(
  'a second Server with a Session named {string}',
  async ({ pairingTarget: { owner } }, title: string) => {
    await startServerSession(owner, title);
  },
);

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

When(
  'Agent {int} starts {string} on the second Server',
  async ({ pairingTarget: { owner } }, agent: number, title: string) => {
    await startServerSession(owner, title, agent);
  },
);

When(
  'I pair with the second Server from the desktop Servers page',
  async ({ page, pairingTarget: { owner, port } }) => {
    await page.goto(new URL('/settings/servers', page.url()).href);
    await addServer(page).click();
    await owner.client.network.setLocalAccess.mutate({ enabled: true });

    const host = await addressBeyondLoopback(port);
    const { invite } = await owner.client.pairing.mint.mutate();

    await approvePairing(owner, () =>
      submitCode(page, { address: `${host}:${port}`, ticket: invite.ticket }),
    );
    await expect(page).toHaveURL(sessionsUrl);
  },
);

const thisComputer = /^This computer/;

// Both Servers run on this Mac, so the second one reports the same computer name; its tab is the one that is not This computer's.
const serverTab = (page: Page, own: boolean): Locator =>
  own
    ? page.getByRole('tab', { name: thisComputer })
    : page.getByRole('tab').filter({ hasNotText: thisComputer });

Then(
  'This computer is selected and only the second Server tab shows attention',
  async ({ page }) => {
    const own = serverTab(page, true);
    const paired = serverTab(page, false);
    await expect(own).toHaveAttribute('aria-selected', 'true');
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
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await checkSessionsRail(page, total);
    }
  },
);

export async function openInTab(
  page: Page,
  title: string,
  own: boolean,
): Promise<void> {
  const tab = serverTab(page, own);

  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await openSession(page, title);
}

When(
  "I open the Session {string} in the second Server's tab",
  async ({ page }, title: string) => openInTab(page, title, false),
);

When(
  "I open the Session {string} in This computer's tab",
  async ({ page }, title: string) => openInTab(page, title, true),
);

Then('the Session URL names This computer', async ({ page }) => {
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('server') === 'server-device',
  );
});

Then(
  'the Session URL names the second Server',
  async ({ page, pairingTarget: { owner } }) => {
    const { publicKey } = await owner.client.devices.serverKey.query();

    await expect(page).toHaveURL(
      (url) => url.searchParams.get('server') === publicKey,
    );
  },
);

When('I go Back in the desktop window', async ({ page }) => {
  await page.goBack();
});

When('I reload in the desktop window', async ({ page }) => {
  await page.reload();
});

When(
  'I watch for errors while I switch Servers',
  async ({ page, pairingTarget: { thrown } }) =>
    watchSessionOpenErrors(page, (message) => {
      if (!thrown.includes(message)) thrown.push(message);
    }),
);

Then(
  'no Session failed to open and nothing was thrown',
  ({ pairingTarget: { thrown } }) => {
    expect(thrown).toEqual([]);
  },
);

When(
  "I show This computer's Sessions from its Server page",
  async ({ page }) => {
    await showServer(page, 'app://app/settings/servers/server-device');
  },
);
