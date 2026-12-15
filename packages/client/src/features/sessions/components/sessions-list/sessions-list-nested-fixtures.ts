import { sessionRows } from '@repo/mocks/app';
import { sessionsListProps } from './sessions-list.mocks';

const parent = {
  ...sessionRows.idle,
  sessionId: 'parent',
  title: 'Investigate the regression',
  activityAt: 100,
  createdAt: 100,
};

const child = {
  ...parent,
  sessionId: 'started',
  title: 'Review the change',
  startedBySessionId: parent.sessionId,
  activityAt: 300,
  createdAt: 300,
};

const descendant = {
  ...child,
  sessionId: 'descendant',
  title: 'Check the edge cases',
  startedBySessionId: child.sessionId,
  activityAt: 200,
  createdAt: 200,
};

export const nestedSessions = {
  ...sessionsListProps,
  sessions: [child, parent, descendant],
};

export const orphanSessions = {
  ...nestedSessions,
  query: 'Review',
  sessions: [child],
};

const todoProgress = { done: 1, inProgress: 1, total: 4 };

export const nestedTodos = {
  ...nestedSessions,
  sessions: nestedSessions.sessions.map((session) => ({
    ...session,
    plan: todoProgress,
  })),
};

// A parent with two started Sessions, the first of which started one of its own: the rail branches, runs past the first's child, and ends at the second.
const firstBranch = {
  ...child,
  sessionId: 'first-branch',
  title: 'Trace the failing test',
  activityAt: 400,
  createdAt: 400,
};

const firstBranchChild = {
  ...descendant,
  sessionId: 'first-branch-child',
  title: 'Bisect the commits',
  startedBySessionId: firstBranch.sessionId,
  activityAt: 350,
  createdAt: 350,
};

export const nestedBranches = {
  ...sessionsListProps,
  sessions: [firstBranch, firstBranchChild, child, parent],
};
