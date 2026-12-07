import type { SessionInfo } from '@repo/contracts';
import { expect, it } from 'vitest';
import type { SessionListState } from '../state';
import { selectSessionChanges } from './changes';

const session: SessionInfo = {
  sessionId: 'session-1',
  projectId: 'project-1',
  agent: 'mock',
  parentSessionId: null,
  startedBySessionId: null,
  updatedAt: 1,
  cwd: '/project',
  status: 'running',
  title: 'Session',
  titleSource: 'agent',
  activity: 'Reading',
  activityAt: 1,
  createdAt: 1,
  checkout: { type: 'main', path: '/project', branch: null },
  plan: null,
  subagents: { running: 0, total: 0 },
  shells: { running: 0, total: 0 },
  archivedAt: null,
  changes: null,
  pullRequest: null,
};

const listed = (information: SessionInfo): SessionListState => [
  { information, running: true },
];

// A running Session's row is read again each time its Feed is written; only what a list shows is news to it.
it('publishes nothing when a row read again differs only in when it was written', (): void => {
  const changes = selectSessionChanges();

  changes(listed(session));

  expect(changes(listed({ ...session, updatedAt: 2 }))).toEqual([]);
});

it('publishes a row whose listed facts changed, with its latest write time', (): void => {
  const changes = selectSessionChanges();
  const next = { ...session, updatedAt: 3, activity: 'Editing' };

  changes(listed(session));

  expect(changes(listed(next))).toEqual([{ type: 'changed', session: next }]);
});
