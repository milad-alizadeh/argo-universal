import { realpathSync } from 'node:fs';
import type { Frame, Page } from '@playwright/test';
import { createBdd } from 'playwright-bdd';
import { expect } from '../fixtures';
import { sessionsUrl, test } from './desktop-pairing';
import { expectMessage } from './new-session';

const { Then } = createBdd(test);

Then(
  "I can choose each Server's Project after switching Servers in New Session",
  async ({ page, app, pairingTarget: { owner } }) => {
    const [pairedProject] = await owner.client.project.list.query();

    if (!pairedProject) throw new Error('The paired Server has no Project');

    await openSeededNewSession(page, pairedProject.id);
    await verifyServerSwitches(
      page,
      realpathSync(app.projectPath),
      pairedProject.path,
    );
  },
);

async function openSeededNewSession(
  page: Page,
  projectId: string,
): Promise<void> {
  const seed = 'Draft for the paired Server';

  const params = new URLSearchParams({ projectId, draft: seed });

  await page.goto(`${sessionsUrl}/new?${params}`);
  await expectMessage(page, seed);
}

async function verifyServerSwitches(
  page: Page,
  ownProjectPath: string,
  pairedProjectPath: string,
): Promise<void> {
  const paths: string[] = [];

  const recordPath = (frame: Frame): void => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname);
  };

  page.on('framenavigated', recordPath);

  try {
    await chooseProjectAfterSwitchingServer(page, ownProjectPath);
    await expectMessage(page, '');
    await chooseProjectAfterSwitchingServer(page, pairedProjectPath);
    expect(paths).not.toContain('/sessions');
  } finally {
    page.off('framenavigated', recordPath);
  }
}

async function chooseProjectAfterSwitchingServer(
  page: Page,
  projectPath: string,
): Promise<void> {
  await page.getByRole('button', { name: /^Server: / }).click();
  await page.getByRole('radio', { checked: false }).click();
  const project = page.getByRole('button', { name: /^Project: / });

  await project.click();
  await page
    .getByRole('radio')
    .filter({ has: page.getByText(projectPath, { exact: true }) })
    .click();
  await expect(page).toHaveURL(`${sessionsUrl}/new`);
}
