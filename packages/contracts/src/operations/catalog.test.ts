import { expect, it } from 'vitest';
import { operations } from '.';
import { operationCatalog } from './catalog';

const lines = operationCatalog()
  .split('\n')
  .filter((line) => line.startsWith('- '));

const sorted = (ids: string[]): string[] =>
  ids.toSorted((a, b) => a.localeCompare(b));

const lineOf = (id: string): string | undefined =>
  lines.find((line) => line.startsWith(`- ${id}(`));

it('lists every Operation an Agent may run on its own line, and no App-only one', () => {
  const listed = lines.map((line) => line.slice(2).split('(', 1).join(''));

  const runnable = Object.values(operations)
    .filter(({ policy }) => policy !== 'person-only')
    .map(({ id }) => id);

  expect(sorted(listed)).toEqual(sorted(runnable));
});

it('names each param, marking the ones an Agent may leave out', () => {
  expect(lineOf('session.rename')).toContain('(title, sessionId?, server?)');
  expect(lineOf('session.new')).toMatch(
    /^- session\.new\(.*projectId\?.*agent\?.*prompt\?.*\)/,
  );
  expect(lineOf('project.list')).toContain('project.list(server?)');
  expect(lineOf('run.start')).toContain('(name, sessionId?, timeoutMs?)');
});

it('shows the values a param takes where its name alone does not say', () => {
  expect(lineOf('session.setTodoStep')).toContain(
    '(step, status: pending|in_progress|completed, sessionId?)',
  );
  expect(lineOf('session.manageSchedule')).toContain(
    'action: pause|resume|delete|setEnd|edit',
  );
  expect(lineOf('session.setConfigOption')).toContain('type: id|boolean');
});

it('shows a union param by its type tags', () => {
  expect(lineOf('project.scheduleCreate')).toContain(
    'cadence: {type: interval|daily|weekdays|weekly|custom}',
  );
});

it('shows an array of small objects by its keys', () => {
  expect(lineOf('session.setTodos')).toContain(
    '(todos: [{content, status?}], sessionId?)',
  );
});

it('gives each Operation the first sentence of its description', () => {
  expect(lineOf('session.cancel')).toContain('Cancel the selected Session’s');
});

it('says to run an Operation directly, and when to look one up', () => {
  const catalog = operationCatalog();

  expect(catalog).toContain(
    'Call simple Operations directly with operation_run',
  );
  expect(catalog).toContain('call operation_list with {"id":"operation.id"}');
});

it('shows a configuration override accepted by the Session creation schema', () => {
  const example = operationCatalog().match(
    /Configuration override: (.*)\. Use IDs/,
  )?.[1];

  expect(example).toBeDefined();
  expect(
    operations['session.new'].params.parse(JSON.parse(example ?? '')),
  ).toMatchObject({
    configOptions: [{ configId: '<configId>', value: '<value>' }],
  });
});

// About 2,875 tokens, including param values and examples for common nested params.
it('stays under 11,500 characters', () => {
  expect(operationCatalog().length).toBeLessThan(11_500);
});
