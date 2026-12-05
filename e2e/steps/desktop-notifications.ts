import {
  installNotificationStub,
  recordedNotificationBodies,
} from '../desktop/notification-api.test.mocks';
import {
  appForeground,
  BackgroundState,
  desktopApplication,
  backgroundWindow,
  windowState,
} from '../desktop/window-state';
import { expect } from '../fixtures';
import { pressWithoutPaint } from './background-click';
import { sessionId } from './feed';
import { Given, When, Then } from './fixtures';
import { expectMessage, messageLabel, sessionOpenTimeout } from './new-session';

Given(
  'the desktop Notification API is recorded',
  async ({ page, app }): Promise<void> => {
    await desktopApplication(app).evaluate(({ BrowserWindow }): void => {
      BrowserWindow.getAllWindows()[0]?.webContents.setBackgroundThrottling(
        true,
      );
    });
    await page.addInitScript(() =>
      localStorage.setItem('device-system-notifications', 'true'),
    );
    await page.addInitScript(installNotificationStub);
    await page.reload();
    const nativeFocus = await page.context().newCDPSession(page);
    await nativeFocus.send('Emulation.setFocusEmulationEnabled', {
      enabled: false,
    });
  },
);

When(
  'I leave the desktop window {string}',
  async ({ page, app }, state: string): Promise<void> => {
    await backgroundWindow(
      desktopApplication(app),
      BackgroundState.parse(state),
    );
    await expect.poll(() => appForeground(page)).toBe(false);
  },
);

Then(
  'one desktop notification for {string} says {string}',
  async ({ page }, title: string, body: string): Promise<void> => {
    await expect
      .poll(() => page.evaluate(() => globalThis.notificationProbe.records))
      .toEqual([
        {
          title,
          body,
          tag: expect.stringMatching(
            new RegExp(`^[^:]+:${sessionId(page)}(?::.+)?$`),
          ),
          closed: false,
        },
      ]);
  },
);

When(
  'I click the desktop notification from Settings',
  async ({ page, app }): Promise<void> => {
    const application = desktopApplication(app);
    const background = await windowState(application);
    expect(await appForeground(page)).toBe(false);
    await pressWithoutPaint(
      page.getByRole('button', { name: 'Settings', exact: true }),
    );
    await expect(page).toHaveURL(/\/settings\//);
    await expect.poll(() => windowState(application)).toEqual(background);
    await page.evaluate(() => globalThis.notificationProbe.click());
  },
);

Then(
  'the desktop notification opens its Session in the foreground',
  async ({ app, page }): Promise<void> => {
    const [notice] = await page.evaluate(
      () => globalThis.notificationProbe.records,
    );

    const notifiedSession = notice?.tag?.split(':')[1];

    if (!notifiedSession) throw new Error('Expected a Session notification');
    await expect(page).toHaveURL(
      (url) => url.pathname === `/sessions/${notifiedSession}`,
    );
    await expect
      .poll(() => windowState(desktopApplication(app)))
      .toEqual({ focused: true, visible: true, minimized: false });
    expect(notice.closed).toBe(true);
  },
);

Then(
  "the Session URL names the notification's Input request",
  async ({ page }): Promise<void> => {
    const [notice] = await page.evaluate(
      () => globalThis.notificationProbe.records,
    );

    const request = notice?.tag?.split(':').slice(2).join(':');

    if (!request) throw new Error('Expected an Input request notification');
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('request') === request,
    );
  },
);

Then(
  'there is no additional desktop notification',
  async ({ page }): Promise<void> => {
    expect(
      await page.evaluate(() => globalThis.notificationProbe.records),
    ).toHaveLength(1);
  },
);

When(
  'I prepare the desktop prompt {string}',
  async ({ page }, prompt: string): Promise<void> => {
    await page.getByRole('textbox', { name: messageLabel }).fill(prompt);
    await expectMessage(page, prompt);
  },
);

When(
  'I send the prepared desktop prompt without activating the window',
  async ({ page }): Promise<void> => {
    const send = page.getByRole('button', { name: 'Send', exact: true });
    await expect(send).toBeEnabled();
    await pressWithoutPaint(send);
    await expect(page).toHaveURL(
      /\/sessions\/(?!new)[^/]+$/,
      sessionOpenTimeout,
    );
    await expectMessage(page, '', true);
  },
);

When(
  'I stop the desktop Turn without activating the window',
  async ({ page }): Promise<void> => {
    await pressWithoutPaint(
      page.getByRole('button', { name: 'Stop', exact: true }),
    );
    await expect(
      page.getByRole('button', { name: 'Stop', exact: true }),
    ).toHaveCount(0);
  },
);

When('I decline the desktop Elicitation', async ({ page }): Promise<void> => {
  await page
    .getByRole('region', { name: 'Elicitation questions' })
    .getByRole('button', { name: 'Skip', exact: true })
    .click();
});

Given('Agent 1 asks successive questions', async (): Promise<void> => {});

When(
  'I decline the desktop Elicitation without activating the window',
  async ({ page }): Promise<void> => {
    await pressWithoutPaint(
      page
        .getByRole('region', { name: 'Elicitation questions' })
        .getByRole('button', { name: 'Skip', exact: true }),
    );
  },
);

Then(
  'the desktop records {int} notifications saying {string}',
  async ({ page }, count: number, body: string): Promise<void> => {
    await expect
      .poll(() => page.evaluate(recordedNotificationBodies))
      .toEqual(Array.from({ length: count }, () => body));
  },
);
