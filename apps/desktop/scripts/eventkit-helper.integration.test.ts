import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type Input = Record<string, string> | string;

type Case = { verb: string; input: Input; message: string };

// What one run wrote and how it ended.
type Run = { exit: number | null; answer: unknown };

const badInput = (message: string): Run => ({
  exit: 2,
  answer: { ok: false, error: { code: 'badInput', message } },
});

const createEvent = 'calendar.create';

const createReminder = 'reminders.create';

const standup = {
  title: 'Standup',
  start: '2026-12-15T09:00+01:00',
  end: '2026-12-15T09:15+01:00',
};

const sources = path.join(import.meta.dirname, '../native/eventkit');

// The real argo-eventkit, built as forge.config.mts builds it. No verb here asks macOS for access.
describe.runIf(process.platform === 'darwin')('argo-eventkit', () => {
  const helper = path.join(
    mkdtempSync(path.join(tmpdir(), 'eventkit-')),
    'argo-eventkit',
  );

  beforeAll(() => {
    execFileSync('/usr/bin/xcrun', [
      'swiftc',
      '-swift-version',
      '5',
      ...readdirSync(sources)
        .filter((file) => file.endsWith('.swift'))
        .map((file) => path.join(sources, file)),
      '-o',
      helper,
    ]);
  }, 300_000);

  const run = (verb: string, input: Input): Run => {
    const result = spawnSync(helper, [verb], {
      input: typeof input === 'string' ? input : JSON.stringify(input),
      encoding: 'utf8',
    });

    return { exit: result.status, answer: JSON.parse(result.stdout) };
  };

  it('reports access for events and reminders without asking', () => {
    const { exit, answer } = run('access.status', {});

    expect(exit).toBe(0);
    expect(answer).toMatchObject({
      ok: true,
      result: {
        events: expect.any(String),
        reminders: expect.any(String),
        attributed: expect.any(Boolean),
      },
    });
  });

  const cases = {
    'a time without an offset': {
      verb: createEvent,
      input: {
        title: 'Dentist',
        start: '2026-12-15T09:00:00',
        end: '2026-12-15T10:00:00+01:00',
      },
      message:
        'start must be ISO 8601 with an offset, such as 2026-12-15T09:00:00+01:00, or a date such as 2026-12-15.',
    },
    'a reminder with no title': {
      verb: createReminder,
      input: { due: '2026-12-15' },
      message: 'title is required.',
    },
    'a timed event with no end': {
      verb: createEvent,
      input: { title: 'Dentist', start: '2026-12-15T09:00+01:00' },
      message: 'end is required.',
    },
    'a date that does not exist': {
      verb: createReminder,
      input: { title: 'Rent', due: '2026-02-30' },
      message: 'due is not a real date: 2026-02-30.',
    },
    'a recurrence part outside the subset': {
      verb: createEvent,
      input: { ...standup, recurrence: 'FREQ=MONTHLY;BYSETPOS=1' },
      message:
        'recurrence does not support BYSETPOS; use FREQ, INTERVAL, BYDAY, BYMONTHDAY, COUNT and UNTIL.',
    },
    'COUNT and UNTIL together': {
      verb: createEvent,
      input: { ...standup, recurrence: 'FREQ=DAILY;COUNT=3;UNTIL=20261231' },
      message: 'recurrence takes COUNT or UNTIL, not both.',
    },
    'alarms that are not minutes': {
      verb: createReminder,
      input: { title: 'Rent', alarms: '-15,soon' },
      message:
        'alarms must be whole minutes relative to the start, such as -15,-60.',
    },
    'an unknown span': {
      verb: 'calendar.delete',
      input: { id: 'x', span: 'all' },
      message: 'span must be this or future.',
    },
    'a range over four years': {
      verb: 'calendar.events',
      input: { from: '2026-01-01', to: '2031-01-01' },
      message: 'from and to can be at most four years apart.',
    },
    'an unknown verb': {
      verb: 'calendar.share',
      input: {},
      message: 'Unknown verb calendar.share.',
    },
    'input that is not a JSON object': {
      verb: 'reminders.list',
      input: '[1]',
      message: 'The input is not a JSON object.',
    },
  } satisfies Record<string, Case>;

  it.each(Object.entries(cases))(
    'refuses %s before checking access',
    (_name, { verb, input, message }) => {
      expect(run(verb, input)).toEqual(badInput(message));
    },
  );
});
