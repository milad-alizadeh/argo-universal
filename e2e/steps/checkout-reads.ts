import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import type { Locator, Page, WebSocketRoute } from '@playwright/test';
import { greetingEditGate } from '@repo/mocks/agent/changed-files-scenario';
import { z } from 'zod';
import { expect, test } from '../fixtures';
import { releaseAgent } from './agent-requests';
import { readAgent } from './agents';
import { Given, Then, When } from './fixtures';

const Request = z.object({
  id: z.number(),
  params: z.object({
    path: z.string(),
    input: z.object({ cursor: z.number().optional() }).optional(),
  }),
});

const RequestFrame = z.union([z.array(z.unknown()), z.looseObject({})]);

const DiffReply = z.object({
  id: z.number(),
  result: z.object({
    data: z.object({ patch: z.object({ text: z.string() }) }),
  }),
});

type ReadRelay = {
  reads: string[];
  fileCursors: number[];
  holdDiff: boolean;
  releaseDiff?: () => void;
};

const relays = new WeakMap<Page, ReadRelay>();

const diffPath = 'session.diff';

const filesPath = 'session.changes';

const checkoutPaths = new Set([filesPath, diffPath, 'media.diffImages']);

function readFrame<Result>(
  schema: z.ZodType<Result>,
  message: string | Buffer,
): Result | undefined {
  if (
    typeof message === 'string' &&
    (message.startsWith('{') || message.startsWith('['))
  )
    return schema.safeParse(JSON.parse(message)).data;

  return undefined;
}

function recordCheckoutRequests(app: WebSocketRoute, relay: ReadRelay): void {
  const server = app.connectToServer();
  const diffs = new Set<number>();

  app.onMessage((message) => {
    const frame = readFrame(RequestFrame, message);

    for (const request of Array.isArray(frame) ? frame : [frame]) {
      const read = Request.safeParse(request).data;

      if (!read || !checkoutPaths.has(read.params.path)) continue;
      relay.reads.push(read.params.path);

      if (read.params.path === diffPath) diffs.add(read.id);

      if (read.params.path === filesPath)
        relay.fileCursors.push(read.params.input?.cursor ?? 0);
    }

    server.send(message);
  });

  server.onMessage((message) => {
    const reply = readFrame(DiffReply, message);

    if (
      reply &&
      diffs.delete(reply.id) &&
      relay.holdDiff &&
      reply.result.data.patch.text.includes('+Hello from the first revision')
    ) {
      relay.holdDiff = false;
      relay.releaseDiff = (): void => app.send(message);

      return;
    }

    app.send(message);
  });
}

Given('the Checkout reads are recorded', async ({ page, server }) => {
  const relay = { reads: [], fileCursors: [], holdDiff: false };

  relays.set(page, relay);

  await page.routeWebSocket(
    (url) => url.host === new URL(server.httpUrl).host,
    (socket) => recordCheckoutRequests(socket, relay),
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

function checkoutRelay(page: Page): ReadRelay {
  const relay = relays.get(page);

  if (!relay) throw new Error('The Checkout request relay is missing');

  return relay;
}

export const changedFileCursors = (page: Page): readonly number[] =>
  checkoutRelay(page).fileCursors;

// The pacer waits for one second after a read before answering a trailing request.
const afterQuietTime = (): Promise<void> => setTimeout(1_500);

When(
  'the Agent sends the Plan after the initial Checkout read',
  async ({ page, app }) => {
    const reads = checkoutRelay(page).reads;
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
  const reads = checkoutRelay(page).reads;
  await test.info().attach('Checkout reads after the Plan', {
    body: JSON.stringify(reads),
    contentType: 'application/json',
  });
  expect(reads).toEqual([]);
});

Given(
  'Agent {int} revises a greeting twice when released',
  async ({ page, server }, ordinal: number) => {
    expect(await readAgent(page, server.httpUrl, ordinal)).toMatchObject({
      id: expect.any(String),
    });
  },
);

const greetingDiff = (page: Page): Locator =>
  page.getByRole('list', { name: 'Changed files', exact: true });

When(
  "I hold the first greeting revision's diff reply",
  async ({ page, app }) => {
    const relay = checkoutRelay(page);

    relay.reads.length = 0;
    relay.holdDiff = true;
    await writeFile(join(app.projectPath, '.git', greetingEditGate(1)), '');
    await expect.poll(() => relay.releaseDiff).toBeDefined();
  },
);

When(
  'the Agent writes the second greeting revision before the first reply arrives',
  async ({ page, app }) => {
    await writeFile(join(app.projectPath, '.git', greetingEditGate(2)), '');
    await expect(
      page.getByText('Both greeting revisions are written.', { exact: true }),
    ).toBeVisible();
    await expect(
      greetingDiff(page).getByText('Hello Argo', { exact: true }),
    ).toBeVisible();
    expect(
      checkoutRelay(page).reads.filter((read) => read === diffPath),
    ).toHaveLength(1);
  },
);

Then(
  'the Inspector shows the second greeting revision after the held reply is delivered',
  async ({ page }) => {
    const relay = checkoutRelay(page);

    relay.releaseDiff?.();
    await expect(
      greetingDiff(page).getByText('Hello from the second revision', {
        exact: true,
      }),
    ).toBeVisible();
  },
);
