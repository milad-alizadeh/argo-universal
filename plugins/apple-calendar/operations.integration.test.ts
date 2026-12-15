import { beforeAll, expect, it } from 'vitest';
import { missingHelper } from './eventkit';
import { ok, refused } from './mocks/fake-eventkit';
import { agent, start } from './mocks/journey';

// A Server in an Argo Session may name the App's real helper folder; these tests name only the fake.
beforeAll(() => {
  delete process.env.ARGO_HELPERS_DIR;
});

const timeoutMs = 30_000;

const listCalendars = 'listCalendars';

const calendars = 'calendar.calendars';

it.each([
  ['listReminderLists', {}, 'reminders.lists'],
  [
    'listReminders',
    { listIds: 'a,b', completed: true, search: 'milk', limit: 5 },
    'reminders.list',
  ],
  [
    'createReminder',
    { title: 'Buy milk', due: '2026-12-15', priority: 'high' },
    'reminders.create',
  ],
  ['completeReminder', { id: 'r1' }, 'reminders.complete'],
  [listCalendars, {}, calendars],
  ['listEvents', { from: '2026-12-15', to: '2026-12-22' }, 'calendar.events'],
  [
    'createEvent',
    {
      title: 'Dentist',
      start: '2026-12-15T09:00:00+01:00',
      end: '2026-12-15T10:00:00+01:00',
      alarms: '-15',
    },
    'calendar.create',
  ],
])(
  '%s runs its one verb of argo-eventkit with its params as JSON on stdin, without asking',
  async (name, params, verb) => {
    const { test, eventKit } = await start();

    const result = await test.operations.run({
      name,
      params,
      caller: agent,
      confirm: () => Promise.reject(new Error(`${name} asked the person`)),
    });

    expect(eventKit.calls()).toEqual([{ verb, input: params }]);
    expect(result).toEqual({ verb, input: params });
  },
  timeoutMs,
);

it.each([
  [
    'updateReminder',
    { id: 'r1', title: 'Buy oat milk', due: '' },
    'reminders.update',
  ],
  ['deleteReminder', { id: 'r1' }, 'reminders.delete'],
  [
    'updateEvent',
    {
      id: 'e1',
      occurrenceStart: '2026-12-15T09:00:00+01:00',
      span: 'future',
      location: 'Room 2',
    },
    'calendar.update',
  ],
  ['deleteEvent', { id: 'e1', span: 'this' }, 'calendar.delete'],
])(
  '%s asks the person before it runs its verb',
  async (name, params, verb) => {
    const { test, eventKit } = await start();
    const asked: string[] = [];

    await test.operations.run({
      name,
      params,
      caller: agent,
      confirm: async ({ title }) => {
        asked.push(title);
      },
    });

    expect(asked).toHaveLength(1);
    expect(eventKit.calls()).toEqual([{ verb, input: params }]);
  },
  timeoutMs,
);

it(
  'runs nothing when the person refuses a delete',
  async () => {
    const { test, eventKit } = await start();

    await expect(
      test.operations.run({
        name: 'deleteReminder',
        params: { id: 'r1' },
        caller: agent,
        confirm: () => Promise.reject(new Error('Not now')),
      }),
    ).rejects.toThrow('Not now');
    expect(eventKit.calls()).toEqual([]);
  },
  timeoutMs,
);

it(
  'lets only the person connect, the one call that makes macOS ask',
  async () => {
    const { test, eventKit } = await start();
    eventKit.answer(
      'access.request',
      ok({ events: 'fullAccess', reminders: 'fullAccess' }),
    );

    await expect(
      test.operations.run({ name: 'connect', caller: agent }),
    ).rejects.toThrow('Only an App can run apple-calendar.connect');
    expect(eventKit.calls()).toEqual([]);

    await test.pages.run({
      operation: 'connect',
      args: {},
      serverDevice: true,
    });

    expect(eventKit.calls()).toEqual([{ verb: 'access.request', input: {} }]);
  },
  timeoutMs,
);

it(
  "passes on the helper's own reason, so the Agent can tell the person what to do",
  async () => {
    const { test, eventKit } = await start();

    const reason =
      'Argo has not been given access to Reminders. Ask the person to run Connect in Argo on this Mac.';

    eventKit.answer('reminders.list', refused('notDetermined', reason, 3));

    await expect(
      test.operations.run({ name: 'listReminders', caller: agent }),
    ).rejects.toThrow(reason);
  },
  timeoutMs,
);

it(
  'finds argo-eventkit in the helper folder the App names to the Server',
  async () => {
    const { test, eventKit } = await start({ helper: 'helpers-folder' });

    await test.operations.run({ name: listCalendars, caller: agent });

    expect(eventKit.calls()).toEqual([{ verb: calendars, input: {} }]);
  },
  timeoutMs,
);

it(
  'says the feature needs the Argo app where the Server has no argo-eventkit',
  async () => {
    const { test } = await start({ helper: 'nowhere' });

    await expect(
      test.operations.run({ name: listCalendars, caller: agent }),
    ).rejects.toThrow(missingHelper);
  },
  timeoutMs,
);

it(
  'reports output that is not an answer instead of passing it on',
  async () => {
    const { test, eventKit } = await start();
    eventKit.answer(calendars, {
      stdout: 'Segmentation fault',
      exit: 139,
    });

    await expect(
      test.operations.run({ name: listCalendars, caller: agent }),
    ).rejects.toThrow('argo-eventkit failed.');
  },
  timeoutMs,
);
