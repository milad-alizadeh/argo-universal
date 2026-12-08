import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { session } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { expect, it, onTestFinished } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { promptedArchiveSession } from '#mocks/archive';
import { ArchivedCheckoutSweep } from './archived-checkout-sweep';
import { removeSessionCheckout } from './checkout-cleanup';

const identity = ['-c', 'user.email=test@example.org', '-c', 'user.name=Test'];

async function gitAt(path: string, ...args: string[]): Promise<void> {
  await promisify(execFile)('git', ['-C', path, ...args]);
}

// A Session worktree after `pnpm install` and a native build: its output is ignored.
async function builtSession(archiveUndoMs = 100): Promise<{
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  path: string;
  sessionId: string;
}> {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const { path, sessionId } = await promptedArchiveSession(host);

  writeFileSync(join(path, '.gitignore'), 'node_modules/\nandroid/\n');
  await gitAt(path, 'add', '.gitignore');
  await gitAt(path, ...identity, 'commit', '-m', 'Ignore build output');
  mkdirSync(join(path, 'node_modules', 'react'), { recursive: true });
  writeFileSync(join(path, 'node_modules', 'react', 'index.js'), '');
  mkdirSync(join(path, 'android', 'build'), { recursive: true });

  return { host, path, sessionId };
}

const keptNotices = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
  sessionId: string,
): Promise<number> =>
  (await host.caller.feed.page({ sessionId, direction: 'tail' })).rows.filter(
    (row) => row.sessionUpdate === 'notice' && row.title === 'Checkout kept',
  ).length;

it('removes an archived Checkout whose only extra files are ignored build output', async () => {
  const { host, path, sessionId } = await builtSession();

  await host.caller.session.archive({ sessionId });

  await expect.poll(() => existsSync(path), { timeout: 10_000 }).toBe(false);
}, 20_000);

it('keeps unsaved work without its build output, and a later sweep removes it once saved', async () => {
  const { host, path, sessionId } = await builtSession(1_000);

  // Written during the Undo window, as an Agent's last write can be.
  await host.caller.session.archive({ sessionId });
  writeFileSync(join(path, 'notes.md'), 'Unsaved notes');

  await expect
    .poll(() => existsSync(join(path, 'node_modules')), { timeout: 10_000 })
    .toBe(false);
  expect(existsSync(join(path, 'android'))).toBe(false);
  expect(existsSync(join(path, 'notes.md'))).toBe(true);
  await expect.poll(() => keptNotices(host, sessionId)).toBe(1);

  const row = host.database
    .select({ keep: session.keepCheckout })
    .from(session)
    .where(eq(session.id, sessionId))
    .get();

  expect(row?.keep).toBe(false);

  const sweep = new ArchivedCheckoutSweep({
    database: host.database,
    now: (): number => Date.now() + 86_400_000,
  });

  onTestFinished((): Promise<void> => sweep.close());

  await sweep.sweep();
  expect(existsSync(join(path, 'notes.md'))).toBe(true);
  expect(await keptNotices(host, sessionId)).toBe(1);

  await gitAt(path, 'add', 'notes.md');
  await gitAt(path, ...identity, 'commit', '-m', 'Save notes');
  await sweep.sweep();

  expect(existsSync(path)).toBe(false);
}, 30_000);

it('leaves the Checkout of a Session that is no longer archived when a cleanup reaches it', async () => {
  const { host, path, sessionId } = await builtSession();

  const row = host.database
    .select()
    .from(session)
    .where(eq(session.id, sessionId))
    .get();

  await removeSessionCheckout(host.database, {
    projectId: row?.projectId ?? '',
    sessionId,
    checkout: { path, branch: row?.checkoutBranch ?? null },
  });

  expect(existsSync(join(path, 'node_modules'))).toBe(true);
}, 20_000);
