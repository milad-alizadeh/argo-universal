import type { OpenPage } from '@argo/plugin-kit/testing';
import { beforeAll, expect, it } from 'vitest';
import { missingHelper } from './eventkit';
import { ok } from './mocks/fake-eventkit';
import { start } from './mocks/journey';

// A Server in an Argo Session may name the App's real helper folder; these tests name only the fake.
beforeAll(() => {
  delete process.env.ARGO_HELPERS_DIR;
});

const timeoutMs = 30_000;

const status = 'access.status';

const connect = 'Connect';

const absent = 'No node matches';

const open = (
  test: Awaited<ReturnType<typeof start>>['test'],
): Promise<OpenPage> => test.pages.open({ path: '/', serverDevice: true });

// The access row for one app, as the page shows it.
const row = (page: OpenPage, title: string): string => {
  const { value } = page.find(
    (node) => node.type === 'FieldGroup.Value' && node.props.title === title,
  ).props;

  return typeof value === 'string' ? value : '';
};

it(
  'places Connect directly after the untitled access rows and their explanation',
  async () => {
    const { test, eventKit } = await start();
    eventKit.answer(
      status,
      ok({ events: 'notDetermined', reminders: 'notDetermined' }),
    );
    const page = await open(test);
    const group = page.find((node) => node.type === 'FieldGroup');
    const [access, action] = group.children;

    expect(access?.props.title).toBeUndefined();
    expect(access?.props.footer).toContain('Connect asks macOS once');
    expect(action?.children).toEqual([page.find(connect)]);
  },
  timeoutMs,
);

it(
  'shows that macOS has not been asked, and Connect asks it',
  async () => {
    const { test, eventKit } = await start();

    eventKit.answer(
      status,
      ok({ events: 'notDetermined', reminders: 'notDetermined' }),
    );
    const page = await open(test);

    expect(row(page, 'Calendar')).toBe('Not asked yet');

    eventKit.answer(
      status,
      ok({ events: 'fullAccess', reminders: 'fullAccess' }),
    );
    const after = await page.press(connect);

    expect(eventKit.calls().map(({ verb }) => verb)).toContain(
      'access.request',
    );
    expect(row(after, 'Reminders')).toBe('Allowed');
    expect(() => after.find(connect)).toThrow(absent);
  },
  timeoutMs,
);

it(
  'points to System Settings once macOS has refused',
  async () => {
    const { test, eventKit } = await start();

    eventKit.answer(status, ok({ events: 'denied', reminders: 'fullAccess' }));
    const page = await open(test);

    expect(row(page, 'Calendar')).toBe('Not allowed');
    expect(() => page.find(connect)).toThrow(absent);
    expect(
      page.find((node) => node.type === 'FieldGroup.Section').props.footer,
    ).toBe(
      'Allow Argo in System Settings › Privacy & Security › Calendars and Reminders, with the Argo app open.',
    );
  },
  timeoutMs,
);

it(
  'says the Argo app is needed where the Server has no argo-eventkit',
  async () => {
    const { test } = await start({ helper: 'nowhere' });

    const page = await open(test);

    expect(page.find((node) => node.type === 'Callout').props.description).toBe(
      missingHelper,
    );
    expect(page.find('Try again').type).toBe('Button');
  },
  timeoutMs,
);

it(
  'says to restart the Server from the Argo app once macOS holds the helper responsible for itself',
  async () => {
    const { test, eventKit } = await start();

    eventKit.answer(
      status,
      ok({
        events: 'notDetermined',
        reminders: 'notDetermined',
        attributed: false,
      }),
    );
    const page = await open(test);

    expect(page.find((node) => node.type === 'Callout').props.description).toBe(
      "Argo's Server is running without the Argo app, so macOS will not let it use Calendar or Reminders. Quit the Server and start it again from the Argo app.",
    );
    expect(() => page.find(connect)).toThrow(absent);
  },
  timeoutMs,
);
