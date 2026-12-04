import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, expect, it } from 'vitest';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { permissionJourney } from '#mocks/native-permission';
import { beginHeldTurn } from '#mocks/operation-race';
import { operationCaller, runOperation } from '#mocks/operations';

const archiveId = 'session.archive';

it('advertises Session confirmations only during a live Turn while a shared CLI token cannot confirm', async () => {
  const { host, session } = await permissionJourney();
  const idle = await session.caller.operations.list.query();
  expect(idle).toContainEqual(
    expect.objectContaining({
      id: 'agent.setAccess',
      enabled: false,
      disabledReason: expect.stringContaining('active Turn'),
    }),
  );
  expect(idle).not.toContainEqual(
    expect.objectContaining({ id: 'session.close' }),
  );
  expect(idle).toContainEqual(
    expect.objectContaining({
      id: archiveId,
      policy: 'allow',
      enabled: true,
    }),
  );
  const user = await operationCaller(host);
  expect(await user.operations.list.query()).toContainEqual(
    expect.objectContaining({
      id: 'session.clear',
      policy: 'ask',
      enabled: false,
    }),
  );
  await beginHeldTurn(host, session.sessionId);
  const active = await session.caller.operations.list.query();
  expect(active).toContainEqual(
    expect.objectContaining({
      id: 'agent.setAccess',
      enabled: true,
      disabledReason: null,
    }),
  );
  expect(active).toContainEqual(
    expect.objectContaining({
      id: archiveId,
      enabled: true,
      disabledReason: null,
    }),
  );
}, 30_000);

it('refuses pairing and Permission answers authenticated only by a control token', async () => {
  const { host, session } = await permissionJourney();
  const user = await operationCaller(host);

  const refusal = {
    data: { code: 'FORBIDDEN' },
    message: expect.stringContaining('authenticated App'),
  };

  await expect(user.pairing.mint.mutate()).rejects.toMatchObject(refusal);
  await expect(
    user.session.answerPermission.mutate({
      sessionId: session.sessionId,
      requestId: 'request',
      optionId: 'allow_once',
    }),
  ).rejects.toMatchObject(refusal);
  await expect(
    user.session.clear.mutate({ sessionId: session.sessionId }),
  ).rejects.toMatchObject(refusal);
}, 30_000);

it.each(['undo', 'expire', 'expire with Git-ignored work'])(
  'archives a dirty Checkout without permission and preserves its work on %s',
  async (action) => {
    const { host, session, target } = await permissionJourney();
    const operations = session.caller.operations;
    const { checkout } = await host.caller.session.get(target);
    assert(checkout.path);
    const file = join(checkout.path, 'uncommitted.txt');
    if (action === 'expire with Git-ignored work')
      ignoreWorkFile(checkout.path);
    writeFileSync(file, 'uncommitted work');

    await beginHeldTurn(host, session.sessionId);
    await expect(
      runOperation(operations, { id: archiveId, params: target }),
    ).resolves.toEqual({});
    expect((await host.caller.session.get(target)).archivedAt).not.toBeNull();
    const snapshot = await waitForAcpSnapshot(
      host,
      session.sessionId,
      () => true,
    );
    expect(snapshot.pendingPermission).toBeNull();
    expect(readFileSync(file, 'utf8')).toBe('uncommitted work');

    if (action === 'undo') {
      await expect(
        runOperation(operations, { id: 'session.unarchive', params: target }),
      ).resolves.toEqual({});
      expect(await host.caller.session.get(target)).toMatchObject({
        archivedAt: null,
        checkout,
      });
    } else {
      await closeTestSession(host, target);
      expect((await host.caller.session.get(target)).archivedAt).not.toBeNull();
    }

    expect(readFileSync(file, 'utf8')).toBe('uncommitted work');
  },
  30_000,
);

function ignoreWorkFile(checkoutPath: string): void {
  const excludeFile = execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude'],
    { cwd: checkoutPath, encoding: 'utf8' },
  ).trim();

  writeFileSync(excludeFile, 'uncommitted.txt\n');
}
