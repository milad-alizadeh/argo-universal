import { type SessionInfo, SessionListInput } from '@repo/contracts';
import { expect, it } from 'vitest';
import { sessionListPage } from './session-list-page';

it.each([
  { archived: false },
  { archived: true },
  { archived: 'all' },
  { archived: false, direction: 'forward' },
  { limit: 10 },
  // No `archived` excludes archived Sessions by default.
  {},
])('accepts the Session list paging mock %j', (pagingInput): void => {
  expect(SessionListInput.parse(pagingInput)).toEqual(pagingInput);
});

it('lists only the Session a `sessionId` names, and none for one it does not list', (): void => {
  expect(
    ids(sessionListPage({ sessionId: 'session-07' }, readRows).sessions),
  ).toEqual(['session-07']);

  expect(sessionListPage({ sessionId: 'missing' }, readRows).sessions).toEqual(
    [],
  );
});

it.each([
  { direction: 'backward' },
  { unexpected: true },
  // The list always orders by creation time, so it takes no order.
  { order: 'created' },
  { limit: 0 },
  { limit: 101 },
  { archived: 'none' },
])('rejects unsupported paging mock fields %j', (pagingInput): void => {
  expect(
    SessionListInput.safeParse({ archived: false, ...pagingInput }).success,
  ).toBe(false);
});

// A listed Session; the later its index, the earlier its creation.
function listedSession(index: number): SessionInfo {
  const id = `session-${String(index).padStart(2, '0')}`;

  return {
    sessionId: id,
    projectId: 'project-1',
    agent: 'mock',
    parentSessionId: null,
    startedBySessionId: null,
    updatedAt: index,
    cwd: '/project',
    status: 'idle',
    title: id,
    titleSource: 'agent',
    activity: '',
    activityAt: index,
    createdAt: 100 - index,
    checkout: { type: 'main', path: '/project', branch: null },
    plan: null,
    subagents: { running: 0, total: 0 },
    shells: { running: 0, total: 0 },
    archivedAt: null,
    changes: null,
    pullRequest: null,
  };
}

const rows = Array.from({ length: 51 }, (_, index) => listedSession(index));

const readRows = (): SessionInfo[] => rows;

const ids = (sessions: SessionInfo[]): string[] =>
  sessions.map((row) => row.sessionId);

it('pages most recently active first across pages', (): void => {
  const page = sessionListPage({}, readRows);

  expect(page.sessions).toHaveLength(50);
  expect(page.sessions[0]?.sessionId).toBe('session-00');

  const next = sessionListPage(
    { cursor: page.nextCursor ?? undefined },
    readRows,
  );

  expect(ids(next.sessions)).toEqual(['session-50']);
  expect(next.nextCursor).toBeNull();
});

it.each([
  ['not base64 JSON', 'bad'],
  [
    'a cursor of another shape',
    Buffer.from(JSON.stringify({ at: 51, sessionId: 'session-49' })).toString(
      'base64url',
    ),
  ],
])('rejects a cursor that is %s', (_case, cursor): void => {
  expect(() => sessionListPage({ cursor }, readRows)).toThrow(
    'Invalid Session list cursor',
  );
});

it('excludes archived Sessions by default, filters archived only with true, and lists both with all', (): void => {
  const mixed = [
    listedSession(1),
    { ...listedSession(2), archivedAt: 50 },
    listedSession(3),
  ];

  expect(ids(sessionListPage({}, () => mixed).sessions)).toEqual([
    'session-01',
    'session-03',
  ]);
  expect(
    ids(sessionListPage({ archived: true }, () => mixed).sessions),
  ).toEqual(['session-02']);
  expect(
    ids(sessionListPage({ archived: 'all' }, () => mixed).sessions),
  ).toEqual(['session-01', 'session-02', 'session-03']);
});

it('pages by most recent activity when ordered by activity and respects limit', (): void => {
  const first = sessionListPage({ limit: 2 }, readRows, 'activity');

  // Higher index has higher activityAt (and lower createdAt).
  expect(ids(first.sessions)).toEqual(['session-50', 'session-49']);
  expect(first.nextCursor).not.toBeNull();

  const second = sessionListPage(
    { limit: 2, cursor: first.nextCursor ?? undefined },
    readRows,
    'activity',
  );

  expect(ids(second.sessions)).toEqual(['session-48', 'session-47']);

  // An activity cursor is rejected by the created-order page reader and vice versa.
  expect(() =>
    sessionListPage(
      { cursor: first.nextCursor ?? undefined },
      readRows,
      'created',
    ),
  ).toThrow('Invalid Session list cursor');
});
