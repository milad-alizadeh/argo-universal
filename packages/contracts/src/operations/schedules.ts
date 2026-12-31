import { z } from 'zod';
import { SessionPromptInput } from '../sessions/prompt';
import type { OperationDefinition } from './index';
import { ScheduleCalendar } from './project-schedules';

const askOutsideProject = 'ask-outside-project';

const scheduleTarget = SessionPromptInput.pick({ sessionId: true });

const schedulePrompt = SessionPromptInput.pick({
  sessionId: true,
  prompt: true,
});

const lastDate = 8_640_000_000_000_000;

const maximumIntervalSeconds = 8_640_000_000_000;

const time = z.int().positive().max(lastDate);

const intervalSeconds = z.int().positive().max(maximumIntervalSeconds);

const onlyIntervalEnds = 'Only Interval follow-ups have an end time';

const hasContent = (prompt: SessionPromptInput['prompt']): boolean =>
  prompt.some((block) => block.type !== 'text' || block.text.trim() !== '');

const scheduleInput = schedulePrompt
  .extend({
    intervalSeconds: intervalSeconds
      .describe('Interval cadence in seconds')
      .optional(),
    onceAt: time.describe('One-time delivery in Unix milliseconds').optional(),
    endsAt: time
      .describe(
        'Interval end in Unix milliseconds. Defaults to 24 hours after creation.',
      )
      .optional(),
  })
  .refine(
    ({ intervalSeconds, onceAt }) =>
      (intervalSeconds === undefined) !== (onceAt === undefined),
    'Specify either intervalSeconds or onceAt',
  )
  .refine(({ prompt }) => hasContent(prompt), 'Enter a Prompt')
  .refine(
    ({ onceAt, endsAt }) => onceAt === undefined || endsAt === undefined,
    onlyIntervalEnds,
  );

const manageInput = scheduleTarget
  .extend({
    id: z.string(),
    action: z.enum(['pause', 'resume', 'delete', 'setEnd']),
    endsAt: time.describe('New Interval end in Unix milliseconds').optional(),
  })
  .refine(
    ({ action, endsAt }) => (action === 'setEnd') === (endsAt !== undefined),
    'Provide endsAt when changing the end time',
  );

// A field left out keeps its saved value.
const editInput = scheduleTarget
  .extend({
    id: z.string(),
    prompt: schedulePrompt.shape.prompt
      .refine(hasContent, 'Enter a Prompt')
      .describe('New Prompt')
      .optional(),
    intervalSeconds: intervalSeconds
      .describe('New Interval cadence in seconds. Counts from now.')
      .optional(),
    onceAt: time
      .describe('New one-time delivery in Unix milliseconds')
      .optional(),
    endsAt: time.describe('New Interval end in Unix milliseconds').optional(),
  })
  .refine(
    ({ prompt, intervalSeconds, onceAt, endsAt }) =>
      (prompt ?? intervalSeconds ?? onceAt ?? endsAt) !== undefined,
    'Provide what to change',
  )
  .refine(
    ({ intervalSeconds, onceAt }) =>
      intervalSeconds === undefined || onceAt === undefined,
    'Specify either intervalSeconds or onceAt',
  )
  .refine(
    ({ onceAt, endsAt }) => onceAt === undefined || endsAt === undefined,
    onlyIntervalEnds,
  );

const schedule = schedulePrompt.extend({
  id: z.string(),
  intervalSeconds: intervalSeconds.nullable(),
  calendar: ScheduleCalendar.nullable(),
  nextAt: time,
  endsAt: time.nullable(),
  lastQueuedAt: z.number().nullable(),
  lastSkippedAt: z.number().nullable(),
  paused: z.boolean(),
  // A task Schedule, made in Scheduled and listed there (ADR-0067).
  listed: z.boolean(),
  state: z.enum(['active', 'paused', 'completed', 'expired']),
});

export const scheduleOperations = {
  'session.schedulePrompt': {
    id: 'session.schedulePrompt',
    label: 'Schedule Prompt',
    icon: 'message',
    description:
      'Schedule a follow-up in an existing Session. Use onceAt for Once or intervalSeconds for Interval. Ask which Session or Project to use when the destination is unclear. Confirm the saved Prompt, Session and next occurrence after saving.',
    params: scheduleInput,
    result: schedule,
    tier: 'act',
    policy: askOutsideProject,
    alwaysAllowable: true,
    keywords: ['schedule', 'recurring'],
  },
  'session.listSchedules': {
    id: 'session.listSchedules',
    label: 'List Schedules',
    icon: 'checklist',
    description:
      "List a Session's Schedules. Includes task Schedules and ones made in the Session, with last delivery and skip times.",
    params: scheduleTarget,
    result: z.array(schedule),
    tier: 'read',
    policy: 'allow',
    keywords: ['schedule'],
  },
  // Its own Operation, so an Always allow for managing a Schedule never covers rewriting it (ADR-0044).
  'session.editSchedule': {
    id: 'session.editSchedule',
    label: 'Edit Schedule',
    icon: 'edit',
    description:
      'Edit a Schedule in place. It keeps its id, pause state and history: send only what changes. Never pause or delete a Schedule and make another to change it. Edit a task Schedule with project.scheduleEdit.',
    params: editInput,
    result: z.strictObject({}),
    tier: 'act',
    policy: askOutsideProject,
    alwaysAllowable: true,
    keywords: ['schedule', 'update', 'interval'],
  },
  'session.manageSchedule': {
    id: 'session.manageSchedule',
    label: 'Manage Schedule',
    icon: 'checklist',
    description:
      "Manage a Session's Schedule. Pause, resume, delete or change its end time. Change its Prompt or cadence with session.editSchedule.",
    params: manageInput,
    result: z.strictObject({}),
    tier: 'act',
    policy: askOutsideProject,
    alwaysAllowable: true,
    keywords: ['schedule'],
  },
} as const satisfies Record<string, OperationDefinition>;
