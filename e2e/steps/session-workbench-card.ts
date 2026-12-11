import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { requests } from './agent-requests';
import { Given, Then, When } from './fixtures';
import { openPhoneWorkbench } from './frame';
import { openHeaderMenu } from './session-header-menu';

// The fixture Plugins' cards in the Workbench column, keyed by the Plugin and the card each declares.
const cardIds = new Map([
  ['Counter card', 'workbench-plugin:counter/counter-card'],
  ['Notes', 'workbench-plugin:lists/notes'],
]);

const cardId = (title: string): string => {
  const id = cardIds.get(title);

  if (id === undefined)
    throw new Error(`No fixture Plugin card is titled ${title}`);

  return id;
};

const cardOf = (page: Page, title: string): Locator =>
  page.getByTestId(cardId(title));

Then(
  'the Session Workbench shows the Plugin card {string}',
  async ({ page }, title: string): Promise<void> => {
    const card = cardOf(page, title);

    await expect(card).toBeVisible();
    await expect(card.getByText(title, { exact: true })).toBeVisible();
  },
);

Then(
  'the Session Workbench has no Plugin card {string}',
  async ({ page }, title: string): Promise<void> => {
    await expect(cardOf(page, title)).toHaveCount(0);
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  },
);

When(
  'I press the Plugin card {string}',
  async ({ page }, title: string): Promise<void> => {
    await page
      .getByRole('button', { name: `Open ${title} overview`, exact: true })
      .click();
  },
);

Then(
  'the Inspector tab {string} shows {string}',
  async ({ page }, tab: string, text: string): Promise<void> => {
    await expect(
      page.getByRole('tabpanel', { name: tab, exact: true }).getByText(text, {
        exact: true,
      }),
    ).toBeVisible();
  },
);

// On the wide Frame, further Plugin actions are in the Session title's menu.
When(
  'I press {string} in the Session header menu',
  async ({ page }, name: string): Promise<void> => {
    const menu = await openHeaderMenu(page);
    await menu.getByRole('menuitem', { name, exact: true }).click();
  },
);

Then(
  'the Inspector has no tab {string}',
  async ({ page }, tab: string): Promise<void> => {
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveCount(
      0,
    );
  },
);

// The Notes card's flag lives in the Plugin's process, so each scenario starts it from a known state.
Given('the Notes card has nothing to show', async ({ page }): Promise<void> => {
  await page
    .getByTestId('desktop-rail')
    .getByRole('button', { name: 'Lists', exact: true })
    .click();
  await page
    .getByTestId('plugin-page')
    .getByRole('button', { name: 'Empty the Notes card', exact: true })
    .click();
});

When('I press Create PR in the Workbench', async ({ page }): Promise<void> => {
  await page.getByRole('button', { name: 'Create PR', exact: true }).click();
});

const createPullRequestPrompt = expect.objectContaining({
  type: 'text',
  text: expect.stringMatching(
    /Use the \/pr skill.*commit the relevant files.*attach it to this Session/,
  ),
});

Then(
  'the Agent receives a Prompt to open and attach the pull request',
  async ({ app }): Promise<void> => {
    await expect
      .poll(
        () =>
          requests(app.requestLogPath, 'session/prompt').at(-1)?.params?.prompt,
      )
      .toEqual(expect.arrayContaining([createPullRequestPrompt]));
  },
);

const workbenchSheet = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Workbench', exact: true });

When('I open the phone Workbench', async ({ page }): Promise<void> => {
  await openPhoneWorkbench(page);
});

const liveCounterSummary = 'Live Counter summary';

Then(
  'the Counter card shows its live summary',
  async ({ page }): Promise<void> => {
    await expect(
      cardOf(page, 'Counter card').getByText(liveCounterSummary, {
        exact: true,
      }),
    ).toBeVisible();
  },
);

// The kit's section draws a visible divider between each separately framed row.
async function counterRowsAreSeparated(sheet: Locator): Promise<boolean> {
  const summary = await sheet
    .getByRole('link', { name: liveCounterSummary })
    .boundingBox();

  const context = await sheet
    .getByRole('link', { name: /^Card for Session / })
    .boundingBox();

  if (!summary || !context) return false;

  return sheet.getByRole('separator').evaluateAll(
    (separators, [first, second]) =>
      first.height === second.height &&
      separators.some((separator) => {
        const divider = separator.getBoundingClientRect();

        return (
          divider.top >= first.y + first.height && divider.bottom <= second.y
        );
      }),
    [summary, context] as const,
  );
}

Then(
  'the phone Workbench gives each Counter row its own frame and separator',
  async ({ page }): Promise<void> => {
    const sheet = workbenchSheet(page);

    await expect(
      sheet.getByRole('link', { name: /^Card for Session / }),
    ).toBeVisible();
    await expect.poll(() => counterRowsAreSeparated(sheet)).toBe(true);
  },
);

When(
  'I open the live Counter summary in the Workbench sheet',
  async ({ page }): Promise<void> => {
    await workbenchSheet(page)
      .getByRole('link', { name: liveCounterSummary, exact: true })
      .click();
  },
);

Then(
  'the phone Workbench shows the full Counter card',
  async ({ page }): Promise<void> => {
    await expect(
      page.getByText('Counter card in full', { exact: true }),
    ).toBeVisible();
  },
);
