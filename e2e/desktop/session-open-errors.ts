import type { Page } from '@playwright/test';

declare global {
  interface Window {
    reportSessionOpenError(text: string): Promise<void>;
  }
}

function watchSessionErrorText(): void {
  new MutationObserver(() => {
    for (const line of document.body?.innerText.split('\n') ?? [])
      if (
        /Couldn't open the Session|This Session doesn't exist|\bNo Session \S/.test(
          line,
        )
      )
        void window.reportSessionOpenError(line);
  }).observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

// The toast is transient. Keep the text outside the renderer so a reload cannot clear it.
export async function watchSessionOpenErrors(
  page: Page,
  report: (message: string) => void,
): Promise<void> {
  await page.exposeFunction('reportSessionOpenError', report);
  await page.addInitScript(watchSessionErrorText);
  await page.evaluate(watchSessionErrorText);
}
