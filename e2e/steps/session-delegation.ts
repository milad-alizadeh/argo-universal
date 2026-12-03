import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { expectListedAgent } from './agents';
import { Given, Then, When } from './fixtures';
import { openSessionRow, sessionRow } from './live-session';
import { sessionOpenTimeout } from './new-session';

const parentTitle = 'Delegate the investigation';

const childTitle = 'Review delegated work';

Given('Agent {int} delegates work through the argo CLI', expectListedAgent);

// The fixture replies only after the supplied CLI has returned a successful settled result.
const expectDelegationReply = async (page: Page): Promise<void> => {
  await expect(
    page
      .getByTestId('feed-scroll')
      .getByText('The delegated Session has started.', { exact: true }),
  ).toBeVisible(sessionOpenTimeout);
};

Then('the supplied CLI has started the delegated Session', ({ page }) =>
  expectDelegationReply(page),
);

When('I return from the Session detail', async ({ page }) => {
  await page.getByRole('link', { name: 'Sessions, back' }).click();
});

Then(
  'the caller has no Agents, because a Started Session is not one',
  async ({ page }) => {
    await openSessionRow(page, sessionRow(page, parentTitle), parentTitle);
    // The caller's Feed has drawn once its delegation reply shows, so a missing Agents button is no race.
    await expectDelegationReply(page);
    await expect(page.getByRole('button', { name: /^Agents: / })).toHaveCount(
      0,
    );
  },
);

When('I open the delegated Session from the list', async ({ page }) => {
  await openSessionRow(page, sessionRow(page, childTitle), childTitle);
});

Then('the delegated Session accepts a new prompt', async ({ page }) => {
  const message = page.getByRole('textbox', { name: 'Message', exact: true });

  await expect(
    page.getByRole('heading', { name: childTitle, exact: true }),
  ).toBeVisible();
  await expect(message).toBeEditable();
  await message.fill('Continue the delegated review');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(message).toHaveText('');
  await expect(
    page.getByText('Continue the delegated review', { exact: true }),
  ).toBeVisible();
});

Then(
  'the delegated Session appears under its calling Session',
  async ({ page }) => {
    await expect(sessionRow(page, parentTitle)).toBeVisible();
    await expect(sessionRow(page, childTitle)).toBeVisible();

    const list = page.getByTestId('sessions-scroll');
    const parent = list.getByText(parentTitle, { exact: true });
    const child = list.getByText(childTitle, { exact: true });

    const parentLeft = await parent.evaluate(
      (row) => row.getBoundingClientRect().left,
    );

    const childLeft = await child.evaluate(
      (row) => row.getBoundingClientRect().left,
    );

    expect(childLeft).toBeGreaterThan(parentLeft);
    await expect(
      list.getByRole('button', { name: parentTitle, exact: true }),
    ).toHaveCount(0);
  },
);

Then(
  'the phone list preserves the delegated Session after its caller',
  async ({ page }) => {
    const rows = page.getByTestId('sessions-scroll').getByRole('button', {
      name: /^(Delegate the investigation|Review delegated work), /,
    });

    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAccessibleName(
      /^Delegate the investigation,/,
    );
    await expect(rows.nth(1)).toHaveAccessibleName(/^Review delegated work,/);
  },
);
