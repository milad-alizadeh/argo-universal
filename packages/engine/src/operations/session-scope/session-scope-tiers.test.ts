import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { expect, it } from 'vitest';
import {
  asks,
  operation,
  promptTo,
  runs,
  scoped,
  startIn,
  type ScopedOperation,
} from './scope-fixtures';

const archiveOperation = 'session.archive';

const get = (sessionId: string): ScopedOperation =>
  operation('session.get', { sessionId });

const branches = (projectId: string): ScopedOperation =>
  operation('project.listBranches', { projectId });

const list = (params: Json): ScopedOperation =>
  operation('session.list', params);

const open = (destination: Json): ScopedOperation =>
  operation('app.open', { destination });

const cases: [ScopedOperation, string][] = [
  [operation('project.list', {}), runs],
  [operation('agent.list', {}), runs],
  [get('unrelated'), runs],
  [get('foreign'), runs],
  [get('missing'), runs],
  [list({}), runs],
  [list({ projectId: 'p2' }), runs],
  [branches('p1'), runs],
  [branches('p2'), runs],
  [operation('project.update', { projectId: 'p1' }), runs],
  [operation(archiveOperation, { sessionId: 'caller' }), runs],
  [operation(archiveOperation, { sessionId: 'started' }), runs],
  [operation(archiveOperation, { sessionId: 'unrelated' }), runs],
  [operation(archiveOperation, { sessionId: 'foreign' }), runs],
  [operation('agent.install', { id: 'mock' }), runs],
  [promptTo('started'), runs],
  [promptTo('caller'), 'CONFLICT'],
  [promptTo('unrelated'), runs],
  [promptTo('foreign'), runs],
  [startIn('p1'), runs],
  [startIn('p2'), runs],
  [operation('session.cancel', { sessionId: 7 }), 'BAD_REQUEST'],
  [open({ screen: 'session', sessionId: 'unrelated' }), runs],
  [open({ screen: 'session', sessionId: 'foreign' }), runs],
  [open({ screen: 'session', sessionId: 'missing' }), runs],
  [open({ screen: 'project', projectId: 'p1' }), runs],
  [open({ screen: 'project', projectId: 'p2' }), runs],
  [open({ screen: 'sessions' }), runs],
  [open({ screen: 'agents' }), runs],
  [open({ screen: 'settings' }), runs],
  [open({ screen: 'plugin', pluginId: 'a', navId: 'b', page: [] }), runs],
  [open({ screen: 'route', href: '/settings' }), 'BAD_REQUEST'],
];

it.each(cases)('%j %s', async (scopedOperation, outcome) => {
  expect((await scoped(scopedOperation)).outcome).toBe(outcome);
});

it('runs a listing with the params it parsed once, across all Projects by default', async () => {
  expect((await scoped(list({}))).invoked).toEqual([list({})]);
});

it('never runs an Operation whose params fail to parse', async () => {
  expect(
    (await scoped(operation('session.cancel', { sessionId: 7 }))).invoked,
  ).toEqual([]);
});

it.each([
  ['caller', runs],
  ['started', runs],
  ['unrelated', runs],
  ['foreign', asks],
])('scopes Schedule changes in %s', async (sessionId, outcome) => {
  const schedules = [
    operation('session.schedulePrompt', {
      sessionId,
      intervalSeconds: 60,
      prompt: [{ type: 'text', text: 'Check the build' }],
    }),
    ...['pause', 'resume', 'delete'].map((action) =>
      operation('session.manageSchedule', { sessionId, id: 'check', action }),
    ),
    operation('session.manageSchedule', {
      sessionId,
      id: 'check',
      action: 'edit',
      intervalSeconds: 900,
    }),
  ];

  for (const schedule of schedules) {
    expect((await scoped(schedule)).outcome).toBe(outcome);
  }
});

it.each(['caller', 'started', 'unrelated', 'foreign'])(
  'reads Session Schedules in %s without asking',
  async (sessionId) => {
    expect(
      (await scoped(operation('session.listSchedules', { sessionId }))).outcome,
    ).toBe(runs);
  },
);

it.each(['p1', 'p2'])(
  'reads Schedules in Project %s without asking',
  async (projectId) => {
    const reads = [
      operation('project.scheduleList', { projectId }),
      operation('project.scheduleHistory', { projectId, id: 'check' }),
      operation('project.schedulePreview', {
        projectId,
        cadence: { type: 'interval', intervalSeconds: 60 },
      }),
    ];

    for (const read of reads) expect((await scoped(read)).outcome).toBe(runs);
  },
);

it('asks before changing a Schedule in another Project', async () => {
  const target = { projectId: 'p2', id: 'check' };

  for (const change of [
    operation('project.scheduleManage', { ...target, action: 'pause' }),
    operation('project.scheduleRunNow', target),
  ])
    expect((await scoped(change)).outcome).toBe(asks);
});
