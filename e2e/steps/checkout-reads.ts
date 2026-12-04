import { setTimeout } from 'node:timers/promises';
import type { Page } from '@playwright/test';
import { z } from 'zod';
import { expect, test } from '../fixtures';
import { releaseAgent } from './agent-requests';
import { readAgent } from './agents';
import { Given, Then, When } from './fixtures';

const Request = z.object({ params: z.object({ path: z.string() }) });

const changedReads = new WeakMap<Page, string[]>();

const checkoutPaths = new Set([
  'session.changes',
  'session.diff',
  'media.diffImages',
]);

Given('the Checkout reads are recorded', async ({ page, server }) => {
  const reads: string[] = [];
  changedReads.set(page, reads);

  await page.routeWebSocket(
    (url) => url.host === new URL(server.httpUrl).host,
    (socket) => {
      const upstream = socket.connectToServer();

      socket.onMessage((message) => {
        if (
          typeof message === 'string' &&
          (message.startsWith('{') || message.startsWith('['))
        ) {
          const frame: unknown = JSON.parse(message);

          for (const request of Array.isArray(frame) ? frame : [frame]) {
            const path = Request.safeParse(request).data?.params.path;

            if (path && checkoutPaths.has(path)) reads.push(path);
          }
        }

        upstream.send(message);
      });
    },
  );
});

Given(
  'Agent {int} plans an edit and waits',
  async ({ page, server }, ordinal: number) => {
    expect(await readAgent(page, server.httpUrl, ordinal)).toMatchObject({
      id: expect.any(String),
    });
  },
);

function checkoutReads(page: Page): string[] {
  const reads = changedReads.get(page);

  if (!reads) throw new Error('The Checkout request relay is missing');

  return reads;
}

// The pacer waits for one second after a read before answering a trailing request.
const afterQuietTime = (): Promise<void> => setTimeout(1_500);

When(
  'the Agent sends the Plan after the initial Checkout read',
  async ({ page, app }) => {
    const reads = checkoutReads(page);
    await expect.poll(() => reads.length).toBeGreaterThan(0);
    await expect(
      page.getByRole('button', { name: 'Stop', exact: true }),
    ).toBeVisible();
    await afterQuietTime();

    await test.info().attach('Checkout reads after the Prompt', {
      body: JSON.stringify(reads),
      contentType: 'application/json',
    });
    expect(reads).toEqual(['session.changes']);
    reads.length = 0;

    releaseAgent(app.requestLogPath);
  },
);

Then('the Plan arrives without rereading the Checkout', async ({ page }) => {
  await expect(
    page.getByText('Plan the greeting', { exact: true }).first(),
  ).toBeVisible();
  await afterQuietTime();
  const reads = checkoutReads(page);
  await test.info().attach('Checkout reads after the Plan', {
    body: JSON.stringify(reads),
    contentType: 'application/json',
  });
  expect(reads).toEqual([]);
});
