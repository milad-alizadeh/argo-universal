import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { expectListedAgent } from './agents';
import { Given, Then, When } from './fixtures';
import { expectMessage, messageLabel, submitButton } from './new-session';

Given('Agent {int} predicts the next Prompt', expectListedAgent);

const suggestionTimeout = { timeout: 45_000 };

const shownSuggestion = (page: Page, text: string): Locator =>
  page.getByText(text, { exact: true }).filter({ visible: true });

Then(
  'the Composer offers the suggestion {string}',
  async ({ page }, suggestion: string): Promise<void> => {
    await expect(shownSuggestion(page, suggestion)).toBeVisible(
      suggestionTimeout,
    );
  },
);

When('I dismiss the follow-up suggestion', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Message' }).press('Escape');
});

Then(
  'the Composer hides the suggestion {string}',
  async ({ page }, suggestion: string) => {
    await expect(shownSuggestion(page, suggestion)).toHaveCount(0);
  },
);

When('I send a follow-up prompt {string}', async ({ page }, prompt: string) => {
  await page.getByRole('textbox', { name: messageLabel }).fill(prompt);
  await submitButton(page).click();
  await expectMessage(page, '');
});
