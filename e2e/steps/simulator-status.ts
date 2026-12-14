import type { Locator, Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';
import { expect, test } from '../fixtures';
import type { Owner } from '../owner';
import { Given, Then, When } from './fixtures';
import { openPhoneWorkbench, reloadApp } from './frame';
import { openSession } from './session-switching';
import { framesMatching } from './web-socket-frames';

type SimulatorClient = Owner['client']['simulator'];

type WatchListener = Parameters<SimulatorClient['watch']['subscribe']>[1];

type SimulatorStatus = Parameters<NonNullable<WatchListener['onData']>>[0];

type SimulatorSkin = NonNullable<
  Awaited<ReturnType<SimulatorClient['skin']['query']>>
>;

type TouchResult = Awaited<ReturnType<SimulatorClient['tap']['mutate']>>;

// These scenarios run in a phone Frame, whose header opens the Simulator through the Workbench sheet.
const workbenchButton = { name: 'Workbench', exact: true };

const deviceName = 'Preview iPhone';

const initial: SimulatorStatus = {
  available: true,
  devices: [
    { udid: 'sim-1', name: deviceName, family: 'iphone', booted: true },
  ],
  selected: 'sim-1',
  build: 'installed',
  appRun: null,
  phase: { kind: 'live' },
  control: 'person',
};

const skin: SimulatorSkin = {
  image:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+1xq8AAAAASUVORK5CYII=',
  width: 200,
  height: 400,
  screen: { x: 10, y: 10, width: 180, height: 380, cornerRadius: 10 },
};

const Request = z.object({
  id: z.number(),
  method: z.string(),
  params: z
    .object({
      path: z.string(),
      input: z.object({ phase: z.string().optional() }).optional(),
    })
    .optional(),
});

interface Fixture {
  initial: SimulatorStatus;
  watch?: (status: SimulatorStatus) => void;
  watchCount: number;
  hold: boolean;
  inputs: number;
  opens: number;
}

const fixtures = new WeakMap<Page, Fixture>();

function prepared(page: Page): Fixture {
  const fixture = fixtures.get(page);

  if (!fixture) throw new Error('The Simulator transport was not prepared');

  return fixture;
}

interface SimulatorTransport {
  route: WebSocketRoute;
  fixture: Fixture;
  local: Set<number>;
}

function observeRequest(
  { route, fixture, local }: SimulatorTransport,
  { id, method, params }: z.infer<typeof Request>,
): boolean {
  const reply = (
    type: 'data' | 'started' | 'stopped',
    data?: SimulatorStatus | SimulatorSkin | TouchResult,
  ): void => route.send(JSON.stringify({ id, result: { type, data } }));

  switch (params?.path) {
    case 'simulator.watch':
      local.add(id);
      fixture.watchCount += 1;
      fixture.watch = (status): void => reply('data', status);
      reply('started');

      if (!fixture.hold) fixture.watch(fixture.initial);

      return true;
    case 'simulator.frames':
      local.add(id);
      reply('started');

      return true;
    case 'simulator.skin':
      reply('data', skin);

      return true;
    case 'simulator.select':
      fixture.opens += 1;

      return true;
    case 'simulator.touch':
      // A press is one input, however many moves and the lift that follow it.
      if (params.input?.phase === 'down') fixture.inputs += 1;
      reply('data', { accepted: true, control: 'person' });

      if (params.input?.phase === 'down') fixture.watch?.(initial);

      return true;
    case 'simulator.tap':
    case 'simulator.swipe':
    case 'simulator.takeControl':
    case 'simulator.handBack':
      fixture.inputs += 1;
      reply('data', { accepted: true, control: 'person' });
      fixture.watch?.(initial);

      return true;
    default:
      if (method !== 'subscription.stop' || !local.delete(id)) return false;

      reply('stopped');

      return true;
  }
}

function connect(route: WebSocketRoute, fixture: Fixture): void {
  const server = route.connectToServer();
  const local = new Set<number>();

  route.onMessage((message) => {
    const requests = framesMatching(message, Request);

    if (!requests.length) {
      server.send(message);

      return;
    }

    const forwarded = requests.filter(
      (request) => !observeRequest({ route, fixture, local }, request),
    );

    if (forwarded.length === requests.length) server.send(message);
    else if (forwarded.length > 0) {
      const ids = new Set(forwarded.map(({ id }) => id));
      const raw: unknown = JSON.parse(message.toString());

      if (Array.isArray(raw))
        server.send(JSON.stringify(raw.filter(({ id }) => ids.has(id))));
    }
  });
}

async function prepareSimulator(
  page: Page,
  status: SimulatorStatus,
): Promise<void> {
  const fixture: Fixture = {
    initial: status,
    watchCount: 0,
    hold: false,
    inputs: 0,
    opens: 0,
  };

  fixtures.set(page, fixture);
  await page.routeWebSocket(/ws:\/\//, (route) => connect(route, fixture));
  await reloadApp(page);
}

Given('the Simulator can delay its status', async ({ page }) => {
  await prepareSimulator(page, initial);
});

Given('an empty Simulator can delay its status', async ({ page }) => {
  await prepareSimulator(page, {
    ...initial,
    selected: null,
    build: null,
    phase: null,
    control: 'agent',
  });
});

async function capture(page: Page, name: string): Promise<void> {
  const path = test.info().outputPath(`${name}.png`);

  await page.screenshot({ path });
  await test.info().attach(name, { path, contentType: 'image/png' });
}

When('I show the Simulator', async ({ page }) => {
  await expect(page.getByRole('button', workbenchButton)).toBeVisible();
  await openPhoneWorkbench(page);
  await page
    .getByRole('dialog', { name: 'Workbench' })
    .getByRole('link', { name: /^Open Simulator/ })
    .click();
});

// The status has the person driving, so the header with the device's name is hidden and only the driving menu shows.
Then('the Simulator shows its selected device', async ({ page }) => {
  await expect(
    page.getByRole('button', { name: 'Simulator actions' }),
  ).toBeVisible();
  await expect(
    page.locator('canvas[aria-label="Simulator screen"]'),
  ).toBeVisible();
});

async function revisitWithStatusHeld(page: Page, title: string): Promise<void> {
  const fixture = prepared(page);
  const { watchCount: visits, watch: previousWatch } = fixture;

  await page.goBack();
  await expect(page).toHaveURL(/\/sessions$/);
  fixture.hold = true;
  await openSession(page, title);
  await expect.poll(() => fixture.watchCount).toBeGreaterThan(visits);
  previousWatch?.(fixture.initial);
  await capture(page, 'Session while Simulator status is held');
}

When(
  'I revisit {string} with the Simulator status held',
  async ({ page }, title: string) => {
    await page.goBack();
    await expect(page.getByRole('button', workbenchButton)).toBeVisible();
    // Leaving the Simulator hands input back to the Agent once; the held revisit counts from zero.
    await expect.poll(() => prepared(page).inputs).toBe(1);
    prepared(page).inputs = 0;
    await revisitWithStatusHeld(page, title);
  },
);

When(
  'I reopen {string} from the Feed with Simulator status held',
  async ({ page }, title: string) => {
    await expect(page.getByRole('button', workbenchButton)).toBeVisible();
    await revisitWithStatusHeld(page, title);
  },
);

const deviceScreen = (page: Page): Locator =>
  page.locator('canvas[aria-label="Simulator screen"]');

Then('the held Simulator does not send input', async ({ page }) => {
  await deviceScreen(page).click();
  expect(prepared(page).inputs).toBe(0);
  await capture(page, 'Simulator device while fresh status is held');
});

When('the Simulator reports that it is reconnecting', ({ page }) => {
  prepared(page).watch?.({
    ...initial,
    phase: { kind: 'reconnecting', attempts: 1 },
  });
});

Then(
  'the Simulator reports the reconnect without sending input',
  async ({ page }) => {
    await expect(page.getByText(/Reconnecting to/)).toBeVisible();
    await deviceScreen(page).click();
    expect(prepared(page).inputs).toBe(0);
  },
);

When('the Simulator reports that the Agent is driving again', ({ page }) => {
  prepared(page).watch?.({ ...initial, control: 'agent' });
});

Then(
  'the Simulator accepts a touch and the person holds control',
  async ({ page }) => {
    const takeControl = page.getByRole('button', { name: 'Take control' });

    await expect(takeControl).toBeVisible();
    await deviceScreen(page).click();
    await expect.poll(() => prepared(page).inputs).toBe(1);
    await expect(takeControl).toHaveCount(0);
    expect(prepared(page).inputs).toBe(1);
    await capture(page, 'Simulator after the person takes input');
  },
);

Then('the Simulator has made one automatic open request', async ({ page }) => {
  await expect.poll(() => prepared(page).opens).toBe(1);
});

Then('the held empty Simulator does not open a device', async ({ page }) => {
  await expect(
    page.getByText('Simulator', { exact: true }).first(),
  ).toBeVisible();
  expect(prepared(page).opens).toBe(0);
});

When('the current Simulator reports an already open device', ({ page }) => {
  prepared(page).watch?.(initial);
});

Then('the Simulator has made no open requests', ({ page }) => {
  expect(prepared(page).opens).toBe(0);
});

// Only a device this Checkout already leases opens by itself (ADR-0074).
When(
  'the current Simulator reports that its leased device is not open',
  ({ page }) => {
    const fixture = prepared(page);

    fixture.watch?.({
      ...fixture.initial,
      devices: fixture.initial.devices.map((device) => ({
        ...device,
        use: {
          kind: 'leased',
          project: 'Argo',
          session: null,
          checkout: 'main',
          current: true,
        },
      })),
    });
  },
);
