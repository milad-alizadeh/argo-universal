import type { Locator, Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';

const workbench = (page: Page): Locator =>
  page.getByTestId('session-workbench');

const Outgoing = z.object({
  id: z.number(),
  method: z.string(),
  params: z.object({ path: z.string() }).optional(),
});

const Incoming = z.object({
  id: z.number(),
  result: z.object({ type: z.string() }),
});

type RunReplies = {
  active: Set<number>;
  hold: boolean;
  held: (() => void)[];
};

const replies = new WeakMap<Page, RunReplies>();

function frames(message: string | Buffer): unknown[] {
  if (typeof message !== 'string') return [];

  if (!message.startsWith('{') && !message.startsWith('[')) return [];
  const data: unknown = JSON.parse(message);

  return Array.isArray(data) ? data : [data];
}

function relayRunReplies(app: WebSocketRoute, status: RunReplies): void {
  const server = app.connectToServer();

  app.onMessage((message) => {
    for (const frame of frames(message)) {
      const request = Outgoing.safeParse(frame).data;

      if (request?.params?.path === 'run.watchStatus')
        status.active.add(request.id);

      if (request?.method === 'subscription.stop')
        status.active.delete(request.id);
    }

    server.send(message);
  });

  server.onMessage((message) => {
    const reply = Incoming.safeParse(frames(message)[0]).data;

    if (
      status.hold &&
      reply?.result.type === 'data' &&
      status.active.has(reply.id)
    ) {
      status.held.push(() => app.send(message));

      return;
    }

    app.send(message);
  });
}

function runReplies(page: Page): RunReplies {
  const status = replies.get(page);

  if (!status) throw new Error('The Run status relay is missing');

  return status;
}

Given(
  'the App’s Run status subscriptions are observed',
  async ({ page, server }) => {
    const status = { active: new Set<number>(), hold: false, held: [] };
    replies.set(page, status);

    await page.routeWebSocket(
      (url) => url.host === new URL(server.httpUrl).host,
      (app) => relayRunReplies(app, status),
    );
  },
);

When('I hold the next Run status reply', async ({ page }) => {
  const status = runReplies(page);
  await expect.poll(() => status.active.size).toBe(1);
  status.hold = true;
});

Then(
  'the Workbench still shows web ready while its Run status reply is held',
  async ({ page }) => {
    const status = runReplies(page);
    await expect.poll(() => status.held.length).toBeGreaterThan(0);
    await expect.poll(() => status.active.size).toBe(1);
    await expect(
      workbench(page).getByRole('button', {
        name: /^Open web Terminal, Ready/,
      }),
    ).toBeVisible();
  },
);

When(
  'I release Run status replies and stop the web Run from the Workbench',
  async ({ page }) => {
    const status = runReplies(page);
    status.hold = false;

    for (const deliver of status.held.splice(0)) deliver();
    await workbench(page).getByRole('button', { name: 'Stop web' }).click();
  },
);

Then('the Workbench shows the live web Run has stopped', async ({ page }) => {
  await expect(
    workbench(page).getByRole('button', { name: 'Open web Terminal, Stopped' }),
  ).toBeVisible();
});
