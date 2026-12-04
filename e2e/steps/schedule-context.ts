import type { Locator, Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { readAgent } from './agents';
import { Given, Then, When } from './fixtures';

const sessionRead = z.object({
  id: z.number(),
  params: z.object({
    path: z.literal('session.get'),
    input: z.object({ sessionId: z.string() }),
  }),
});

const reply = z.object({ id: z.number(), result: z.unknown() });

type ScheduleReads = {
  sessions: string[];
  hold: boolean;
  release?: () => void;
  selectedSessionId?: string;
};

const asks = new WeakMap<Page, ScheduleReads>();

function readsFor(page: Page): ScheduleReads {
  const reads = asks.get(page);

  if (!reads) throw new Error('The Schedule snapshot relay was not set up');

  return reads;
}

function relayReads(app: WebSocketRoute, reads: ScheduleReads): void {
  const server = app.connectToServer();
  const pending = new Set<number>();

  app.onMessage((message) => {
    if (typeof message === 'string') {
      const decoded: unknown = JSON.parse(message);

      for (const frame of Array.isArray(decoded) ? decoded : [decoded]) {
        const request = sessionRead.safeParse(frame).data;

        if (!request) continue;
        pending.add(request.id);
        reads.sessions.push(request.params.input.sessionId);
      }
    }

    server.send(message);
  });

  server.onMessage((message) => {
    const response =
      typeof message === 'string'
        ? reply.safeParse(JSON.parse(message)).data
        : undefined;

    if (response && pending.delete(response.id) && reads.hold) {
      reads.release = (): void => app.send(message);

      return;
    }

    app.send(message);
  });
}

Given(
  'Session snapshots are recorded for Schedule creation',
  async ({ page, server }) => {
    const reads: ScheduleReads = { sessions: [], hold: false };
    asks.set(page, reads);

    await page.routeWebSocket(
      (url) => url.host === new URL(server.httpUrl).host,
      (socket) => relayReads(socket, reads),
    );
  },
);

When('I hold Session snapshot replies', ({ page }) => {
  readsFor(page).hold = true;
});

Then('no Session snapshot was requested for Schedule creation', ({ page }) => {
  const reads = readsFor(page);
  const [, sessionId] = new URL(page.url()).pathname.split('/').filter(Boolean);

  expect(sessionId).toBeTruthy();
  expect(reads.sessions).toEqual([]);
  reads.selectedSessionId = sessionId;
});

const form = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'New Schedule' });

When('I open the New Schedule form', async ({ page }) => {
  await page.getByRole('button', { name: 'New Schedule', exact: true }).click();
});

Then('the form waits for the selected Session', async ({ page }) => {
  await expect.poll(() => readsFor(page).release).toBeDefined();
  await expect(form(page)).toContainText('Loading Session');
  await expect(
    form(page).getByRole('button', { name: 'Create Schedule' }),
  ).toHaveCount(0);
});

When('I release the selected Session snapshot', ({ page }) => {
  const reads = readsFor(page);

  reads.hold = false;
  reads.release?.();
});

Then(
  'the new Schedule uses Project {string} and Agent {int}',
  async ({ page, server }, project: string, ordinal: number) => {
    const agent = await readAgent(page, server.httpUrl, ordinal);

    await expectScheduleChoices(page, project, agent.name);
    const reads = readsFor(page);

    expect(reads.sessions).toEqual([reads.selectedSessionId]);
  },
);

export async function expectScheduleChoices(
  page: Page,
  project: string,
  agent: string,
): Promise<void> {
  const dialog = form(page);

  await expect(dialog.getByText(project, { exact: true })).toBeVisible();
  await expect(dialog.getByRole('link', { name: /^Advanced/ })).toContainText(
    agent,
  );
}
