import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  changesOf,
  createOf,
  draftOf,
  localTime,
  type Schedule,
} from './schedule-draft';

const day = 86_400_000;

const now = 1_800_000_000_000;

const later = now + day;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
});

afterEach(() => {
  vi.useRealTimers();
});

const interval: Schedule = {
  id: 'watch',
  sessionId: 'session',
  prompt: [{ type: 'text', text: 'Check the started Sessions' }],
  intervalSeconds: 300,
  calendar: null,
  nextAt: later + 12_345,
  endsAt: later + day + 12_345,
  lastQueuedAt: null,
  lastSkippedAt: null,
  paused: false,
  listed: false,
  state: 'active',
};

const once: Schedule = { ...interval, intervalSeconds: null, endsAt: null };

const edit = (
  item: Schedule,
  patch: Partial<ReturnType<typeof draftOf>>,
): ReturnType<typeof changesOf> => {
  const saved = draftOf(item);

  return changesOf(item, saved, { ...saved, ...patch });
};

it('sends only the new interval when 5 minutes becomes 15', () => {
  expect(draftOf(interval).minutes).toBe('5');
  expect(edit(interval, { minutes: '15' })).toEqual({ intervalSeconds: 900 });
});

it('sends nothing when nothing changed, whatever the saved seconds', () => {
  expect(edit(interval, {})).toEqual({});
  expect(edit({ ...interval, intervalSeconds: 7 }, {})).toEqual({});
  expect(edit(once, {})).toEqual({});
  expect(edit({ ...interval, endsAt: null }, {})).toEqual({});
});

it('keeps the attachments of an edited Prompt', () => {
  const image = {
    type: 'image' as const,
    mimeType: 'image/png',
    blob: { blobId: 'shot', mime: 'image/png', bytes: 2 },
  };

  const item = { ...interval, prompt: [...interval.prompt, image] };

  expect(edit(item, { text: ' Summarize them ' })).toEqual({
    prompt: [{ type: 'text', text: 'Summarize them' }, image],
  });
});

it('changes the date, the end and the kind of Schedule', () => {
  const at = later + 2 * day;

  expect(edit(once, { once: localTime(at) })).toEqual({ onceAt: at });
  expect(edit(interval, { end: localTime(at) })).toEqual({ endsAt: at });
  expect(edit(interval, { cadence: 'once', once: localTime(at) })).toEqual({
    onceAt: at,
  });
  expect(edit(once, { cadence: 'interval', minutes: '15' })).toEqual({
    intervalSeconds: 900,
  });
});

it('asks for a future time when a finished Schedule is saved', () => {
  const past = now - day;

  expect(() => edit({ ...once, nextAt: past, state: 'completed' }, {})).toThrow(
    'Choose a future delivery time',
  );
  expect(() =>
    edit({ ...interval, endsAt: past, state: 'expired' }, { minutes: '15' }),
  ).toThrow('Choose a future end time');
});

it('refuses an empty Prompt and an interval that is not positive', () => {
  expect(() => edit(interval, { text: ' ' })).toThrow('Enter a Prompt');
  expect(() => edit(interval, { minutes: '0' })).toThrow('positive interval');
  expect(() => createOf(draftOf())).toThrow('Enter a Prompt');
});
