import { test, type Page } from '@playwright/test';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';

type Diagnostics = {
  developmentWarningsEnabled: boolean;
  backWarnings: string[];
  allocationWarnings: number;
  allocations: unknown[];
  closes: string[];
  opened: number;
  closed: number;
  transport: { event: string; socket: number; elapsedMs: number }[];
  heights: { list: string; rows: number[] }[];
};

const diagnostics = new WeakMap<Page, Diagnostics>();

const developmentWarningsEnabled = process.env.ARGO_E2E_WEB_DIAGNOSTICS === '1';

function expectDevelopmentWarningsAbsent(check: () => void): Promise<void> {
  return test.step('Check Metro development warnings', (step) => {
    step.skip(
      !developmentWarningsEnabled,
      'Set ARGO_E2E_WEB_DIAGNOSTICS=1 to run the development warning check',
    );
    check();
  });
}

function observed(page: Page): Diagnostics {
  const observation = diagnostics.get(page);

  if (!observation) throw new Error('Start recording App diagnostics first');

  return observation;
}

Given('the web App diagnostics are recorded', ({ page, server }) => {
  const observation: Diagnostics = {
    developmentWarningsEnabled,
    backWarnings: [],
    allocationWarnings: 0,
    allocations: [],
    closes: [],
    opened: 0,
    closed: 0,
    transport: [],
    heights: [],
  };

  diagnostics.set(page, observation);
  page.on('console', (message) => {
    const body = message.text();

    if (body.includes('router.canGoBack() was called during render'))
      observation.backWarnings.push(body);

    if (body.startsWith('[legend-list] No unused container available')) {
      observation.allocationWarnings += 1;
      void message
        .args()[1]
        ?.jsonValue()
        .then(
          (data) => observation.allocations.push(data),
          () => {},
        );
    }

    if (body.includes('App connection closed')) observation.closes.push(body);
  });

  const started = performance.now();

  const transport = (event: string, socket: number): void => {
    observation.transport.push({
      event,
      socket,
      elapsedMs: Math.round(performance.now() - started),
    });
  };

  page.on('websocket', (socket) => {
    if (new URL(socket.url()).host !== new URL(server.httpUrl).host) return;

    observation.opened += 1;
    const id = observation.opened;
    transport('created', id);
    socket.once('framereceived', () => transport('first frame', id));
    socket.on('socketerror', () => transport('error', id));
    socket.on('close', () => {
      observation.closed += 1;
      transport('close', id);
    });
  });
});

When('the Engine stays stopped for five seconds', async ({ app, page }) => {
  await app.restartEngine(async () => {
    await expect(
      page
        .getByText(/^(Reconnecting…|Can't reach .+)$/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 5000));
  });
});

Then('the development App has no render-time Back warning', ({ page }) =>
  expectDevelopmentWarningsAbsent(() => {
    expect(observed(page).backWarnings).toEqual([]);
  }),
);

Then('the {word} row heights are recorded', async ({ page }, list: string) => {
  const rows =
    list === 'Sessions'
      ? page
          .getByTestId('sessions-scroll')
          .getByRole('button', { name: /^Long list Session / })
      : page.getByTestId('feed-scroll').getByTestId('feed-column');

  await expect(rows.first()).toBeVisible();

  const heights = await rows.evaluateAll((elements) =>
    elements
      .map((element) => element.getBoundingClientRect().height)
      .filter((height) => height > 0),
  );

  expect(heights.length).toBeGreaterThan(0);
  observed(page).heights.push({ list, rows: heights });
  await page.screenshot({ path: test.info().outputPath(`${list}-rows.png`) });
});

Then('the development App does not allocate containers on demand', ({ page }) =>
  expectDevelopmentWarningsAbsent(() => {
    expect(observed(page).allocationWarnings).toBe(0);
  }),
);

Then(
  'the web App replaces one live Connection after the Server stops',
  ({ page }) => {
    const { closes, transport } = observed(page);
    const successful = transport.filter(({ event }) => event === 'first frame');

    expect(successful).toHaveLength(2);

    const [before, after] = successful;

    const closed = transport.find(
      ({ event, socket }) => event === 'close' && socket === before?.socket,
    );

    expect(closed?.elapsedMs).toBeLessThan(after?.elapsedMs ?? 0);
    expect(
      closes.filter((report) => report.includes('Server stopping')),
    ).toHaveLength(1);
  },
);

Then('the web App diagnostics are reported', async ({ page }) => {
  await test.info().attach('web-warning-diagnostics', {
    body: JSON.stringify(observed(page)),
    contentType: 'application/json',
  });
});
