import type { Locator, Page, WebSocket } from '@playwright/test';
import { z } from 'zod';
import { expect, test } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { framesMatching } from './web-socket-frames';

const OutputSubscription = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({ path: z.literal('agents.authTerminalOutput') }),
});

const Poll = z.object({
  method: z.literal('query'),
  params: z.object({ path: z.literal('agents.authTerminal') }),
});

const Stop = z.object({
  id: z.number(),
  method: z.literal('subscription.stop'),
});

type Requests = { subscriptions: number; polls: number; active: Set<number> };

const requestsOf = new WeakMap<Page, Requests>();

function observeTerminal(socket: WebSocket, requests: Requests): void {
  socket.on('framesent', ({ payload }) => {
    for (const request of framesMatching(payload, OutputSubscription)) {
      requests.subscriptions += 1;
      requests.active.add(request.id);
    }

    requests.polls += framesMatching(payload, Poll).length;

    for (const request of framesMatching(payload, Stop))
      requests.active.delete(request.id);
  });
  socket.on('close', () => requests.active.clear());
  socket.on('framereceived', ({ payload }) => {
    for (const reply of framesMatching(payload, SubscriptionStopped))
      requests.active.delete(reply.id);
  });
}

const SubscriptionStopped = z.object({
  id: z.number(),
  result: z.object({ type: z.literal('stopped') }),
});

Given('sign-in terminal requests are observed', ({ page }) => {
  const requests = { subscriptions: 0, polls: 0, active: new Set<number>() };

  requestsOf.set(page, requests);
  page.on('websocket', (socket) => observeTerminal(socket, requests));
});

const terminal = (page: Page): Locator =>
  page.getByRole('region', { name: 'Agent sign-in terminal' });

Then(
  'the sign-in terminal shows {string}',
  async ({ page }, prompt: string) => {
    await expect(terminal(page).getByText(prompt).first()).toBeVisible();

    const path = test.info().outputPath('sign-in-terminal.png');

    await page.screenshot({ path });
    await test
      .info()
      .attach('Sign-in terminal', { path, contentType: 'image/png' });
  },
);

Then(
  'the sign-in terminal uses one subscription and no polling requests',
  ({ page }) => {
    expect(requestsOf.get(page)).toMatchObject({ subscriptions: 1, polls: 0 });
  },
);

When('I press Enter in the sign-in terminal', async ({ page }) => {
  await terminal(page).getByRole('textbox').press('Enter');
});

Then('no sign-in terminal subscription remains open', async ({ page }) => {
  await expect.poll(() => requestsOf.get(page)?.active.size).toBe(0);
});
