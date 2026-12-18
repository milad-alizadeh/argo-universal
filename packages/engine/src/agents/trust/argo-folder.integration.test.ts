import { mkdir, mkdtemp, realpath, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Database } from '@repo/db';
import { expect, it, onTestFinished } from 'vitest';
import { insertSession, openTestDatabase } from '#mocks/database';
import { argoTrustFolder } from './argo-folder';
import { isCursorFolderTrusted, trustCursorFolder } from './cursor-trust';

const projectPath = '/project';

const runtimeDirectory = '/home/.argo';

const worktreesFolderName = 'worktrees';

const projectId = 'project-1';

const worktrees = join(runtimeDirectory, worktreesFolderName, projectId);

const refusedName = 'amber-otter-1';

const checkoutPath = join(worktrees, refusedName);

function database(): Database {
  const opened = openTestDatabase({}, projectPath);

  onTestFinished(opened.remove);

  return opened.database;
}

const folderFor = (path: string): string | undefined =>
  argoTrustFolder({ database: database(), runtimeDirectory }, path);

// What the Trust button does for a refused folder.
async function pressTrust(
  runtime: string,
  refused: string,
  home: string,
): Promise<void> {
  const folder = argoTrustFolder(
    { database: database(), runtimeDirectory: runtime },
    refused,
  );

  if (folder === undefined) throw new Error(`Refused ${refused}`);

  await trustCursorFolder(folder, home);
}

it('trusts a Project folder itself', () => {
  expect(folderFor(projectPath)).toBe(projectPath);
});

it('trusts the Checkout of a Session Argo stored', () => {
  const opened = openTestDatabase({}, projectPath);

  onTestFinished(opened.remove);
  insertSession(opened.database, { id: 'session-2', checkoutPath });

  expect(
    argoTrustFolder(
      { database: opened.database, runtimeDirectory },
      checkoutPath,
    ),
  ).toBe(checkoutPath);
});

/*
 * A Session whose Agent refused its Checkout never reached a row, and Argo removed the worktree.
 * The folder Argo keeps that Project's worktrees in is what the Trust press records, so the Checkout
 * of the Session that opens next is trusted too.
 */
it('trusts the worktrees folder for a Checkout Argo made but stored no Session for', () => {
  expect(folderFor(join(worktrees, 'nimble-otter-4579b4'))).toBe(worktrees);
});

it('refuses a folder outside every Project and Checkout', () => {
  expect(folderFor('/Users/someone/secrets')).toBeUndefined();
});

it('refuses a worktrees folder of a Project Argo does not have', () => {
  expect(
    folderFor(
      join(runtimeDirectory, worktreesFolderName, 'project-9', refusedName),
    ),
  ).toBeUndefined();
});

it('refuses the worktrees folder itself, which no Agent is asked about', () => {
  expect(folderFor(worktrees)).toBeUndefined();
});

// Cursor names the real path of the Checkout it refused, which a linked runtime folder does not match.
it('finds the worktrees folder when the runtime folder is reached through a link', async () => {
  const real = await realpath(await mkdtemp(join(tmpdir(), 'argo-runtime-')));
  const link = join(await mkdtemp(join(tmpdir(), 'argo-link-')), 'runtime');
  const made = join(real, worktreesFolderName, projectId);

  await symlink(real, link);
  await mkdir(made, { recursive: true });

  expect(
    argoTrustFolder(
      { database: database(), runtimeDirectory: link },
      join(made, refusedName),
    ),
  ).toBe(made);
});

/*
 * The whole answer to a refused Checkout: the Trust press records the worktrees folder, and Cursor
 * counts that for the Checkout of the Session that opens next, with no second prompt.
 */
it('leaves the Checkout a later Session makes trusted', async () => {
  const home = await mkdtemp(join(tmpdir(), 'cursor-home-'));

  const runtime = await realpath(
    await mkdtemp(join(tmpdir(), 'argo-runtime-')),
  );

  const made = join(runtime, worktreesFolderName, projectId);
  const next = join(made, 'silver-otter-2');

  await mkdir(next, { recursive: true });
  await pressTrust(runtime, join(made, refusedName), home);

  expect(await isCursorFolderTrusted(next, home)).toBe(true);
});
