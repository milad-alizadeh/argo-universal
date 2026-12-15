import type { Argo } from '@argo/plugin-kit';

// The verbs argo-eventkit takes, one per declared Capability (ADR-0082).
export type Verb =
  | 'access.status'
  | 'access.request'
  | 'reminders.lists'
  | 'reminders.list'
  | 'reminders.create'
  | 'reminders.complete'
  | 'reminders.update'
  | 'reminders.delete'
  | 'calendar.calendars'
  | 'calendar.events'
  | 'calendar.create'
  | 'calendar.update'
  | 'calendar.delete';

export type Input = Readonly<Record<string, string | number | boolean>>;

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

const helper = 'argo-eventkit';

// Inside the Operation limit of 30 s, and past the helper's own 15 s wait for an unanswered prompt.
const helperTimeoutMs = 25_000;

// The helper exists only where the desktop App started the Server, which names Argo's helper folder (ADR-0082).
export const missingHelper =
  'Apple Calendar works only on a Server the Argo app started on this Mac. Open Argo, or restart the Server from the Argo app, then try again.';

type Answer =
  | { ok: true; result: Json }
  | { ok: false; error: { code: string; message: string } };

function isJson(value: unknown): value is Json {
  if (value === null) return true;

  if (['string', 'number', 'boolean'].includes(typeof value)) return true;

  return typeof value === 'object' && Object.values(value).every(isJson);
}

function isAnswer(value: unknown): value is Answer {
  if (typeof value !== 'object' || value === null || !('ok' in value))
    return false;

  if (value.ok === true) return 'result' in value && isJson(value.result);

  if (value.ok !== false || !('error' in value)) return false;

  const { error } = value;

  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}

function parse(stdout: string): Answer | null {
  try {
    const value: unknown = JSON.parse(stdout);

    return isAnswer(value) ? value : null;
  } catch {
    return null;
  }
}

// An error whose message an Agent can act on: the helper's own, or why it gave none.
export class EventKitError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

// Runs one verb with its params as JSON on stdin, and answers its result or throws its error.
export async function eventKit(
  argo: Argo,
  verb: Verb,
  input: Input = {},
): Promise<Json> {
  const run = await argo.process
    .run([helper, verb], {
      input: JSON.stringify(input),
      timeoutMs: helperTimeoutMs,
    })
    .catch((error: Error) => {
      // Only a program PATH lacks means the Server has no helper; a refusal says why itself.
      if (error.message.includes('ENOENT'))
        throw new EventKitError(missingHelper, 'missing');

      throw error;
    });

  if (run.timedOut)
    throw new EventKitError(
      'Calendar and Reminders did not answer in time. Try again.',
      'timedOut',
    );

  const answer = parse(run.stdout);

  if (!answer) {
    const said = run.stderr.trim();

    throw new EventKitError(
      said ? `argo-eventkit failed: ${said}` : 'argo-eventkit failed.',
      'failed',
    );
  }

  if (!answer.ok)
    throw new EventKitError(answer.error.message, answer.error.code);

  return answer.result;
}
