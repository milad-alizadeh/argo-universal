import type { Argo } from '@argo/plugin-kit';
import { eventKit, type Input, type Verb } from './eventkit';

// Writes change what the access page and other readers show.
const writes = new Set<Verb>([
  'reminders.create',
  'reminders.complete',
  'reminders.update',
  'reminders.delete',
  'calendar.create',
  'calendar.update',
  'calendar.delete',
]);

type OperationName = Parameters<Argo['operations']['register']>[0];

// Each Operation runs one verb of argo-eventkit with the params core already checked.
const routes: readonly (readonly [OperationName, Verb])[] = [
  ['listReminderLists', 'reminders.lists'],
  ['listReminders', 'reminders.list'],
  ['createReminder', 'reminders.create'],
  ['completeReminder', 'reminders.complete'],
  ['updateReminder', 'reminders.update'],
  ['deleteReminder', 'reminders.delete'],
  ['listCalendars', 'calendar.calendars'],
  ['listEvents', 'calendar.events'],
  ['createEvent', 'calendar.create'],
  ['updateEvent', 'calendar.update'],
  ['deleteEvent', 'calendar.delete'],
];

export function registerOperations(argo: Argo): void {
  for (const [name, verb] of routes)
    argo.operations.register(name, async (params: Input) => {
      const result = await eventKit(argo, verb, params);

      if (writes.has(verb)) argo.changed();

      return result;
    });

  // The only call that may make macOS ask; the person presses it with the Argo app open.
  argo.operations.register('connect', async () => {
    const result = await eventKit(argo, 'access.request');

    argo.changed();

    return result;
  });
}
