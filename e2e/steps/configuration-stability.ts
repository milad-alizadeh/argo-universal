import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { requests } from './agent-requests';
import { When, Then } from './fixtures';

When(
  'I adjust effort without the configuration disappearing',
  async ({ page }) => {
    const segments = await openEffort(page);
    const original = await segments.elementHandle();

    await adjustEffort({ page, segments }, 'Home', 'Low');
    await adjustEffort({ page, segments }, 'End', 'High');
    expect(await original?.evaluate((element) => element.isConnected)).toBe(
      true,
    );
  },
);

Then('configuration discovery has not sent a prompt', async ({ app }) => {
  expect(requests(app.requestLogPath, 'session/prompt')).toHaveLength(0);
});

const trigger = (page: Page): Locator =>
  page.getByRole('button', { name: 'Agent and model' });

async function openEffort(page: Page): Promise<Locator> {
  await trigger(page).click();
  const segments = page.getByRole('group', { name: 'Effort' });
  await segments.getByRole('button', { pressed: true }).focus();

  return segments;
}

async function adjustEffort(
  { page, segments }: { page: Page; segments: Locator },
  key: 'Home' | 'End',
  effort: 'Low' | 'High',
): Promise<void> {
  await page.keyboard.press(key);
  await expect(trigger(page)).toContainText(effort);
  await expect(
    segments.getByRole('button', { name: effort, pressed: true }),
  ).toBeFocused();
}
