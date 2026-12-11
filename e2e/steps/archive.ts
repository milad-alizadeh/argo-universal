import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import type { Locator, Page } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { localRequests } from './agent-requests';
import { sessionId } from './feed';
import { Given, When, Then } from './fixtures';
import {
  archivedSessionRow,
  liveSessionRow,
  openSessionRow,
  sessionRow,
} from './live-session';
import { mutate, mutateWithResult, query } from './server-query';

const archivedToastTitle = /session archived/i;

const uncommittedFile = 'pending.txt';

const uncommittedContents = 'Uncommitted work\n';

export const checkoutPath = (app: {
  projectPath: string;
  requestLogPath: string;
}): string => {
  const projectPath = realpathSync(app.projectPath);

  const checkout = localRequests(app, 'session/new')
    .map((request) => request.params?.cwd)
    .findLast((cwd) => cwd !== undefined && realpathSync(cwd) !== projectPath);

  if (!checkout) throw new Error('The Agent did not open a worktree Checkout');

  return checkout;
};

Given(
  "an uncommitted file in the Session's Checkout",
  async ({ app }): Promise<void> => {
    await writeFile(
      join(checkoutPath(app), uncommittedFile),
      uncommittedContents,
    );
  },
);

Then(
  "the uncommitted file remains in the Session's Checkout",
  async ({ app }): Promise<void> => {
    // A cancelled archive must not remove the Checkout at its five-second deadline.
    await setTimeout(5_500);

    expect(
      await readFile(join(checkoutPath(app), uncommittedFile), 'utf8'),
    ).toBe(uncommittedContents);
  },
);

// The right-click menu on the Session's row.
async function openRowMenu(page: Page, title: string): Promise<Locator> {
  await page
    .getByRole('button', { name: new RegExp(`^${title}, `) })
    .click({ button: 'right' });

  return page.getByRole('menu');
}

When(
  'I archive the Session {string} from its row',
  async ({ page }, title: string): Promise<void> => {
    const menu = await openRowMenu(page, title);
    await menu.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  },
);

When(
  'I confirm the archive after the Checkout warning',
  async ({ page }): Promise<void> => {
    const dialog = page.getByRole('dialog', { name: 'Archive Session?' });

    await expect(
      dialog.getByText(/Removing the Checkout will discard uncommitted files/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  },
);

Then(
  'the Sessions list no longer shows the live Session',
  async ({ page }): Promise<void> => {
    await expect(liveSessionRow(page)).toHaveCount(0);
  },
);

Then(
  'a toast announces the archive and offers Undo',
  async ({ page }): Promise<void> => {
    await expect(page.getByText(archivedToastTitle)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Undo', exact: true }),
    ).toBeVisible();
  },
);

When('I undo the archive', async ({ page }): Promise<void> => {
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText(archivedToastTitle)).toHaveCount(0);
});

Then(
  'the Archived filter shows the Session {string}',
  async ({ page }, title: string): Promise<void> => {
    // A row's text lives in lanes beside its press target, which a Plugin item can empty, so its name says Archived.
    const row = archivedSessionRow(page, title);

    await expect(row).toBeVisible();
  },
);

When(
  'I open the archived Session {string}',
  async ({ page }, title: string): Promise<void> => {
    await openSessionRow(page, sessionRow(page, title), title);
  },
);

Then(
  'the Session page is read-only instead of showing the Composer',
  async ({ page }): Promise<void> => {
    await expect(page.getByText(/read-only/i)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Message' })).toHaveCount(0);
  },
);

Then(
  'the Session {string} offers Rename but not Archive',
  async ({ page }, title: string): Promise<void> => {
    const menu = await openRowMenu(page, title);
    await expect(
      menu.getByRole('menuitem', { name: 'Archive', exact: true }),
    ).toHaveAttribute('aria-disabled', 'true');
    await expect(
      menu.getByRole('menuitem', { name: 'Rename', exact: true }),
    ).toBeEnabled();
  },
);

const scheduleId = z.object({ id: z.string() });

const scheduleStates = z.array(
  z.object({
    paused: z.boolean(),
    prompt: z.array(z.object({ text: z.string() })),
  }),
);

const activeSchedule = 'Check the active Schedule';

const pausedSchedule = 'Check the manually paused Schedule';

Given(
  'the Session has an active Schedule and a manually paused Schedule',
  async ({ page, server }): Promise<void> => {
    const target = { sessionId: sessionId(page) };
    const connection = { page, httpUrl: server.httpUrl };

    const createSchedule = (
      text: string,
    ): Promise<z.infer<typeof scheduleId>> =>
      mutateWithResult({
        ...connection,
        procedure: 'session.schedulePrompt',
        input: {
          ...target,
          intervalSeconds: 3600,
          prompt: [{ type: 'text', text }],
        },
        output: scheduleId,
      });

    await createSchedule(activeSchedule);
    const { id } = await createSchedule(pausedSchedule);
    await mutate({
      ...connection,
      procedure: 'session.manageSchedule',
      input: { ...target, id, action: 'pause' },
    });
  },
);

async function expectSchedules(
  page: Page,
  httpUrl: string,
  activeIsPaused: boolean,
): Promise<void> {
  const row = liveSessionRow(page);

  await expect(row).toBeVisible();
  await row.click();
  await expect
    .poll(() =>
      query({
        page,
        httpUrl,
        procedure: 'session.listSchedules',
        input: { sessionId: sessionId(page) },
        output: scheduleStates,
      }),
    )
    .toEqual(
      expect.arrayContaining([
        { paused: activeIsPaused, prompt: [{ text: activeSchedule }] },
        { paused: true, prompt: [{ text: pausedSchedule }] },
      ]),
    );
}

const resumeOffer = (page: Page): Locator =>
  page.getByRole('button', { name: 'Resume', exact: true });

Then(
  'both Schedules are paused and Resume is offered',
  async ({ page, server }): Promise<void> => {
    await expect(resumeOffer(page)).toBeVisible();
    await expectSchedules(page, server.httpUrl, true);
  },
);

When('I resume the Schedule after Undo', async ({ page }): Promise<void> => {
  await resumeOffer(page).click();
});

Then(
  'only the manually paused Schedule stays paused',
  async ({ page, server }): Promise<void> => {
    await expectSchedules(page, server.httpUrl, false);
  },
);
