import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { releaseAgent } from './agent-requests';
import { readAgent } from './agents';
import { checkoutPath } from './archive';
import {
  giveGreetingAContinuation,
  greetingDiffRelay,
  releaseGreetingDiffs,
} from './changed-diff-cursor';
import { Given, When, Then } from './fixtures';
import { onPhone, openPhoneWorkbench, wide } from './frame';
import { submitButton } from './new-session';

const greetingPath = 'greeting.txt';

const updatedGreeting = 'Hello Argo';

const execute = promisify(execFile);

Given(
  'the App follows a {word} system appearance',
  async ({ page }, theme: string) => {
    if (theme !== 'light' && theme !== 'dark')
      throw new Error(`Unknown appearance: ${theme}`);
    await page.emulateMedia({ colorScheme: theme });
  },
);

async function capture(page: Page, name: string): Promise<void> {
  const file = test
    .info()
    .outputPath(`${name}-${test.info().attachments.length}.png`);

  await page.screenshot({ path: file });
  await test.info().attach(name, { path: file, contentType: 'image/png' });
}

Given('the Project has a committed greeting', async ({ app }) => {
  await writeFile(path.join(app.projectPath, greetingPath), 'Hello world\n');
  await execute('git', ['add', greetingPath], { cwd: app.projectPath });
  await commitGreeting(app.projectPath);
});

const gitAuthor = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];

async function commitGreeting(cwd: string): Promise<void> {
  await execute('git', [...gitAuthor, 'commit', '-qm', 'Greeting'], { cwd });
  await execute('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], {
    cwd,
  });
}

Given(
  'Agent {int} edits a file and keeps its Turn running',
  async ({ page, server }, ordinal: number) => {
    expect(await readAgent(page, server.httpUrl, ordinal)).toMatchObject({
      id: expect.any(String),
    });
  },
);

// With nothing written, a running Turn's one Composer button is Stop.
async function expectRunning(page: Page): Promise<void> {
  await expect(
    page.getByRole('button', { name: 'Stop', exact: true }),
  ).toBeVisible();
  await expect(submitButton(page)).toHaveCount(0);
}

Then(
  /^the changed-files entry shows (\d+) files? while the Turn runs$/,
  async ({ page }, count: number) => {
    await expectRunning(page);
    await capture(page, `changed-files-${count}-before-entry`);
    await expectEntry(page, count);

    await expectRunning(page);
  },
);

async function expectEntry(page: Page, count: number): Promise<void> {
  if (onPhone(page)) return expectPhoneEntry(page, count);

  await expectDesktopEntry(page, count);
}

async function expectDesktopEntry(page: Page, count: number): Promise<void> {
  const workbench = page.getByTestId('session-workbench');

  const changes = workbench.getByRole('button', {
    name: 'Open Changes overview',
  });

  await expect(page.getByTestId('desktop-workbench')).toBeVisible();
  await expect(workbench).toBeAttached();

  if (count === 0) return expect(changes).toHaveCount(0);

  await expect(
    page
      .getByTestId('workbench-changes')
      .getByText(`${count} files`, { exact: true }),
  ).toBeVisible();
}

async function expectPhoneEntry(page: Page, count: number): Promise<void> {
  await expect(await phoneFilesEntry(page, count)).toBeVisible();
  await capture(page, `changed-files-${count}-workbench`);
  await page.keyboard.press('Escape');
}

async function phoneFilesEntry(page: Page, count: number): Promise<Locator> {
  await openPhoneWorkbench(page);

  return page.getByRole('dialog', { name: 'Workbench' }).getByRole('link', {
    name: count === 0 ? /^Changed files(?:, 0)?$/u : `Changed files, ${count}`,
    exact: true,
  });
}

When('the Agent edits the greeting', async ({ app }) => {
  releaseAgent(app.requestLogPath);
});

When('I open the changed files', async ({ page }) => openChangedFiles(page));

// Files open when the list loads, so the greeting's diff shows with no press on its header.
export async function openChangedFiles(page: Page): Promise<void> {
  await (onPhone(page) ? openPhoneSheet(page) : openInspector(page));
}

async function openPhoneSheet(page: Page): Promise<void> {
  await (await phoneFilesEntry(page, 1)).click();
}

export async function openInspector(page: Page, count = 1): Promise<void> {
  await page
    .getByTestId('session-workbench')
    .getByRole('button', { name: 'Open Changes overview' })
    .click();
  await expect(
    page.getByText(`0/${count} viewed`, { exact: true }),
  ).toBeVisible();
}

export function greetingHeader(page: Page): Locator {
  return page.getByRole('button', {
    name: 'Diff for greeting.txt',
    exact: true,
  });
}

Then(
  'the changed greeting diff opens while the Turn runs',
  async ({ page }) => {
    const diff = greetingDiff(page);

    await expect(diff.getByText('Hello world', { exact: true })).toBeVisible();
    await expect(
      diff.getByText(updatedGreeting, { exact: true }),
    ).toBeVisible();

    await reopenDiff(page);
    await capture(page, 'changed-files-open-diff');

    if (onPhone(page)) await page.keyboard.press('Escape');

    await expectRunning(page);
  },
);

async function reopenDiff(page: Page): Promise<void> {
  const diff = greetingDiff(page);
  const file = greetingHeader(page);

  await file.click();
  await expect(diff.getByText(updatedGreeting, { exact: true })).toBeHidden();
  await file.click();
  await expect(diff.getByText(updatedGreeting, { exact: true })).toBeInViewport(
    { ratio: 1 },
  );
}

export function greetingDiff(page: Page): Locator {
  return page.getByRole('list', { name: 'Changed files', exact: true });
}

Given(
  'the Server returns a shorter first diff page',
  async ({ page, server }) => {
    await giveGreetingAContinuation(page, server.httpUrl);
  },
);

When(
  'I scroll and resize while the next diff page is pending',
  async ({ page }) => {
    const relay = greetingDiffRelay(page);
    await expect.poll(() => relay.held.length).toBe(1);

    for (const height of [600, 700, wide.height]) {
      await page.setViewportSize({ ...wide, height });
      await greetingDiff(page).hover();
      await page.mouse.wheel(0, 1000);
      await expect(greetingDiff(page)).toBeVisible();
    }

    expect(relay.continuationReads).toBe(1);
    releaseGreetingDiffs(relay);
  },
);

async function expectGreetingPages(page: Page): Promise<void> {
  const list = greetingDiff(page);
  await expect(greetingHeader(page)).toBeVisible();
  await expect(list.getByText(updatedGreeting, { exact: true })).toBeVisible();
  await expect(
    list.getByText('Second page of the greeting', { exact: true }),
  ).toBeVisible();
}

Then('both greeting diff pages appear', async ({ page }) => {
  await expectGreetingPages(page);
  await capture(page, 'changed-files-continuation');
});

When(
  'I close the Changes Inspector and hold fresh diff replies',
  async ({ page }) => {
    greetingDiffRelay(page).hold = 'refresh';
    await page
      .getByRole('button', { name: 'Close Changes', exact: true })
      .click();
    await expect(greetingDiff(page)).toBeHidden();
  },
);

Then(
  'both cached greeting diff pages appear before the refresh answers',
  async ({ page }) => {
    const relay = greetingDiffRelay(page);
    await expect.poll(() => relay.held.length).toBeGreaterThan(0);
    await expectGreetingPages(page);
    await capture(page, 'changed-files-cached-continuation');
    releaseGreetingDiffs(relay);
  },
);

const externalGreeting = 'Hello from outside Argo';

When(
  'an external edit changes the greeting while the Server is down',
  async ({ page, app }) => {
    await app.restartEngine(async () => {
      await expect(
        page
          .getByText('Reconnecting…', { exact: true })
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await writeFile(
        path.join(checkoutPath(app), greetingPath),
        `${externalGreeting}\n`,
      );
    });
  },
);

Then(
  'the Inspector shows the external greeting after reconnection',
  async ({ page }) => {
    const diff = greetingDiff(page);
    await expect(diff.getByText(externalGreeting, { exact: true })).toBeVisible(
      {
        timeout: 30_000,
      },
    );
    await expect(diff.getByText(updatedGreeting, { exact: true })).toBeHidden();
    await capture(page, 'changed-files-after-reconnect');
  },
);
