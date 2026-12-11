import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionGetOutput } from '@repo/contracts';
import { assert, expect, it } from 'vitest';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { archiveProjectPath } from '#mocks/archive';
import { closeTestSession } from '#mocks/close-session';
import {
  permissionJourney,
  type PermissionJourney,
} from '#mocks/native-permission';
import { beginHeldTurn } from '#mocks/operation-race';
import { operationCaller, runOperation } from '#mocks/operations';

const archiveId = 'session.archive';

const unsavedWork = 'uncommitted work';

const unsavedFile = 'uncommitted.txt';

// Ignored files are rebuildable output (ADR-0071), except env files, which hold the person's secrets.
const ignoredEnvFile = '.env.local';

const ignoredEnv = 'ignored env';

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

it('undoes an Agent archive with the same Checkout and uncommitted work', async () => {
  const { host, session, target, checkout, file } = await archiveWithWork();

  await expect(
    runOperation(session.caller.operations, {
      id: 'session.unarchive',
      params: target,
    }),
  ).resolves.toEqual({});
  expect(await host.caller.session.get(target)).toMatchObject({
    archivedAt: null,
    checkout,
  });
  expect(readFileSync(file, 'utf8')).toBe(unsavedWork);
}, 30_000);

it.each(['untracked', ignoredEnv] as const)(
  'retains %s work after the Undo window for an Agent archive',
  async (work) => {
    const { host, target, file } = await archiveWithWork(work);

    await closeTestSession(host, target);

    expect((await host.caller.session.get(target)).archivedAt).not.toBeNull();
    expect(readFileSync(file, 'utf8')).toBe(unsavedWork);
  },
  30_000,
);

type ArchivedWork = Pick<PermissionJourney, 'host' | 'session' | 'target'> & {
  checkout: SessionGetOutput['checkout'];
  file: string;
};

async function archiveWithWork(
  work: 'untracked' | typeof ignoredEnv = 'untracked',
): Promise<ArchivedWork> {
  const journey = await permissionJourney();
  const { host, session, target } = journey;
  const { checkout } = await host.caller.session.get(target);

  assert(checkout.path);
  const name = work === ignoredEnv ? ignoredEnvFile : unsavedFile;
  const file = join(checkout.path, name);

  if (work === ignoredEnv) ignoreWorkFile(host, name);
  writeFileSync(file, unsavedWork);

  await beginHeldTurn(host, session.sessionId);
  await expect(
    runOperation(session.caller.operations, { id: archiveId, params: target }),
  ).resolves.toEqual({});
  expect((await host.caller.session.get(target)).archivedAt).not.toBeNull();

  const snapshot = await waitForAcpSnapshot(
    host,
    session.sessionId,
    () => true,
  );

  expect(snapshot.pendingPermission).toBeNull();
  expect(readFileSync(file, 'utf8')).toBe(unsavedWork);

  return { host, session, target, checkout, file };
}

function ignoreWorkFile(host: PermissionJourney['host'], name: string): void {
  const excludeFile = join(archiveProjectPath(host), '.git', 'info', 'exclude');

  appendFileSync(excludeFile, `\n${name}\n`);
}
