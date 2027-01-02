import type { ScheduleControls } from '../hooks/use-schedules';

export type Schedule = ScheduleControls['items'][number];

type Create = Parameters<ScheduleControls['create']>[0];

type Changes = Parameters<ScheduleControls['edit']>[1];

export type Cadence = 'once' | 'interval';

// What the Schedule form holds while the person edits it, each date as local time.
export interface ScheduleDraft {
  text: string;
  cadence: Cadence;
  once: string;
  minutes: string;
  // Left out until chosen, so a new Schedule takes the Server's own end time.
  end: string | undefined;
}

const secondsPerMinute = 60;

const millisecondsPerMinute = 60_000;

const dateTimeLength = 16;

const oneHour = 3_600_000;

export const oneDay = 86_400_000;

export function localTime(stamp: number): string {
  const offset = new Date(stamp).getTimezoneOffset() * millisecondsPerMinute;

  return new Date(stamp - offset).toISOString().slice(0, dateTimeLength);
}

export function futureTime(text: string | undefined, error: string): number {
  const timestamp = new Date(text ?? '').getTime();

  if (Number.isNaN(timestamp) || timestamp <= Date.now())
    throw new Error(error);

  return timestamp;
}

const deliveryTime = (draft: ScheduleDraft): number =>
  futureTime(draft.once, 'Choose a future delivery time');

const endTime = (draft: ScheduleDraft): number =>
  futureTime(draft.end, 'Choose a future end time');

function promptText(draft: ScheduleDraft): Create['prompt'][number] {
  const text = draft.text.trim();

  if (!text) throw new Error('Enter a Prompt');

  return { type: 'text', text };
}

function intervalSecondsOf(draft: ScheduleDraft): number {
  const intervalSeconds = Number(draft.minutes) * secondsPerMinute;

  if (!Number.isSafeInteger(intervalSeconds) || intervalSeconds <= 0) {
    throw new Error('Enter a positive interval in minutes');
  }

  return intervalSeconds;
}

const newDraft = (): ScheduleDraft => ({
  text: '',
  cadence: 'once',
  once: localTime(Date.now() + oneHour),
  minutes: '60',
  end: undefined,
});

export function draftOf(item?: Schedule): ScheduleDraft {
  const draft = newDraft();

  if (!item) return draft;

  const text = item.prompt
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('\n\n');

  if (item.intervalSeconds === null)
    return { ...draft, text, once: localTime(item.nextAt) };

  return {
    ...draft,
    text,
    cadence: 'interval',
    minutes: String(item.intervalSeconds / secondsPerMinute),
    end: item.endsAt === null ? undefined : localTime(item.endsAt),
  };
}

export function createOf(draft: ScheduleDraft): Create {
  const prompt = [promptText(draft)];

  if (draft.cadence === 'once') return { prompt, onceAt: deliveryTime(draft) };

  return {
    prompt,
    intervalSeconds: intervalSecondsOf(draft),
    endsAt: draft.end === undefined ? undefined : endTime(draft),
  };
}

function timingChanges(
  item: Schedule,
  saved: ScheduleDraft,
  draft: ScheduleDraft,
): Changes {
  const recast = draft.cadence !== saved.cadence;

  if (draft.cadence === 'once') {
    // A Schedule that already ran needs a new date to run again.
    return recast || draft.once !== saved.once || item.state === 'completed'
      ? { onceAt: deliveryTime(draft) }
      : {};
  }

  return {
    ...((recast || draft.minutes !== saved.minutes) && {
      intervalSeconds: intervalSecondsOf(draft),
    }),
    ...((draft.end !== saved.end || item.state === 'expired') && {
      endsAt: endTime(draft),
    }),
  };
}

// Only what the person changed, so a date shown to the minute never rounds the saved one, and a new Prompt never moves the next run.
export function changesOf(
  item: Schedule,
  saved: ScheduleDraft,
  draft: ScheduleDraft,
): Changes {
  const timing = timingChanges(item, saved, draft);

  if (draft.text === saved.text) return timing;

  const attachments = item.prompt.filter(({ type }) => type !== 'text');

  return { ...timing, prompt: [promptText(draft), ...attachments] };
}
