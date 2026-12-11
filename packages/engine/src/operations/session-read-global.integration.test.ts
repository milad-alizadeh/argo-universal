import { expect, it, vi } from 'vitest';
import { runOperation } from '#mocks/operations';
import { probeEntry } from '#mocks/plugin-settings';
import { sessionReadScope } from '#mocks/session-read-scope';

it('allows discovery and global reads while retaining Plugin secret masking', async () => {
  const { host, calling, user } = await sessionReadScope(true);
  await host.caller.plugin.setSetting({
    pluginId: 'probe',
    key: 'token',
    value: 'fixture-private-read-secret',
  });

  // A saved setting restarts the Plugin; both reads must see it settled.
  await vi.waitFor(async () => {
    expect((await probeEntry(host.caller))?.state).toBe('running');
  });

  for (const id of [
    'registry.get',
    'agent.list',
    'plugin.list',
    'agent.getAccess',
  ] as const)
    expect(
      await runOperation(calling.caller.operations, { id, params: {} }),
    ).toEqual(await runOperation(user.operations, { id, params: {} }));

  const settings = await runOperation(calling.caller.operations, {
    id: 'plugin.getSettings',
    params: { pluginId: 'probe' },
  });

  expect(settings).toMatchObject({
    values: { host: 'github.com' },
    secretsSet: ['token'],
  });
  expect(JSON.stringify(settings)).not.toContain('fixture-private-read-secret');

  const discovered = await calling.caller.operations.list.query();

  for (const id of [
    'session.list',
    'session.get',
    'session.feed',
    'session.changes',
    'session.diff',
    'session.listAgents',
    'session.listShells',
    'session.listBranches',
    'project.listBranches',
    'registry.get',
    'agent.list',
    'agent.getAccess',
    'plugin.list',
    'plugin.getSettings',
    'diagram.validate',
  ])
    expect(discovered).toContainEqual(
      expect.objectContaining({ id, enabled: true, disabledReason: null }),
    );
}, 30_000);
