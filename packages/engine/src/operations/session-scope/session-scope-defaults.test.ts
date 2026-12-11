import { expect, it } from 'vitest';
import { operation, runs, scoped } from './scope-fixtures';

const work = [{ type: 'text', text: 'Work' }];

const newSession = 'session.new';

it('starts a Session in the caller’s Project, with its Agent, leaving the Checkout to the Project, when session.new names only the Prompt', async () => {
  const { outcome, invoked } = await scoped(
    operation(newSession, { prompt: work }),
  );

  expect(outcome).toBe(runs);
  expect(invoked).toEqual([
    expect.objectContaining({
      id: newSession,
      params: {
        projectId: 'p1',
        agent: 'caller-agent',
        configOptions: [],
        prompt: work,
      },
    }),
  ]);
});

it('keeps the Project, Agent and Checkout session.new names', async () => {
  const params = {
    projectId: 'p1',
    agent: 'other-agent',
    checkout: { type: 'starter' },
    prompt: work,
  };

  const { invoked } = await scoped(operation(newSession, params));

  expect(invoked).toEqual([
    expect.objectContaining({
      params: { ...params, configOptions: [] },
    }),
  ]);
});

it('renames the calling Session when session.rename names no Session', async () => {
  const { outcome, invoked } = await scoped(
    operation('session.rename', { title: 'Renamed' }),
  );

  expect(outcome).toBe(runs);
  expect(invoked).toEqual([
    { id: 'session.rename', params: { sessionId: 'caller', title: 'Renamed' } },
  ]);
});

it('lists the Slash commands of the caller’s Agent in its Project, or of the Session the params name', async () => {
  const listed = 'session.listSlashCommands';

  const { invoked } = await scoped(operation(listed, {}));

  const { invoked: named } = await scoped(
    operation(listed, { sessionId: 'other' }),
  );

  expect(invoked).toEqual([
    { id: listed, params: { projectId: 'p1', agent: 'caller-agent' } },
  ]);
  expect(named).toEqual([{ id: listed, params: { sessionId: 'other' } }]);
});
