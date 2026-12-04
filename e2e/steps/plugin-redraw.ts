import type { Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { framesMatching } from './web-socket-frames';

const DrawRequest = z.object({
  id: z.number(),
  params: z.object({
    path: z.literal('plugins.draw'),
    input: z.object({
      pluginId: z.literal('counter'),
      path: z.literal('/redraw'),
    }),
  }),
});

const DrawResponse = z.object({
  id: z.number(),
  result: z.object({ type: z.literal('data').optional() }),
});

interface Redraw {
  mode: 'pass' | 'fail' | 'hold';
  failed: number;
  held: (() => void)[];
}

const redraws = new WeakMap<Page, Redraw>();

function connect(route: WebSocketRoute, redraw: Redraw): void {
  const server = route.connectToServer();
  const draws = new Set<number>();

  route.onMessage((message) => {
    for (const { id } of framesMatching(message, DrawRequest)) draws.add(id);
    server.send(message);
  });

  server.onMessage((message) => {
    const draw = framesMatching(message, DrawResponse).find(({ id }) =>
      draws.delete(id),
    );

    if (draw && redraw.mode === 'fail') {
      redraw.failed += 1;
      route.send(
        JSON.stringify({
          ...draw,
          result: {
            ...draw.result,
            data: { kind: 'failed', error: 'Draw failed' },
          },
        }),
      );
    } else if (draw && redraw.mode === 'hold') {
      redraw.held.push(() => route.send(message));
    } else {
      route.send(message);
    }
  });
}

function redrawFor(page: Page): Redraw {
  const redraw = redraws.get(page);

  if (!redraw) throw new Error('Counter draw relay is missing');

  return redraw;
}

Given('Counter draws can fail or wait', async ({ page }) => {
  const redraw: Redraw = { mode: 'pass', failed: 0, held: [] };
  redraws.set(page, redraw);
  await page.routeWebSocket(/ws:\/\//, (route) => connect(route, redraw));
});

When('Counter draws begin to fail', ({ page }) => {
  redrawFor(page).mode = 'fail';
});

Then('the Server answers with a Counter draw failure', async ({ page }) => {
  await expect.poll(() => redrawFor(page).failed).toBeGreaterThan(0);
});

When('the next Counter draw is held', ({ page }) => {
  redrawFor(page).mode = 'hold';
});

When('I go back to Counter', async ({ page }) => {
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    page.getByText('Counter fixture', { exact: true }),
  ).toBeVisible();
});

Then(
  "the cold redraw fixture loads without Counter's content",
  async ({ page }) => {
    await expect.poll(() => redrawFor(page).held.length).toBeGreaterThan(0);
    await expect(
      page.getByLabel('Loading page', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Counter fixture', { exact: true }),
    ).toBeHidden();
  },
);

Then(
  'the redraw fixture is visible while its draw is still held',
  async ({ page }) => {
    await expect.poll(() => redrawFor(page).held.length).toBeGreaterThan(0);
    await expect(
      page.getByText('Redraw fixture', { exact: true }),
    ).toBeVisible();
  },
);

When('the held Counter draw is delivered', ({ page }) => {
  const redraw = redrawFor(page);
  redraw.mode = 'pass';

  for (const release of redraw.held.splice(0)) release();
});

Then('the redraw fixture is absent', async ({ page }) => {
  await expect(page.getByText('Redraw fixture', { exact: true })).toBeHidden();
});
