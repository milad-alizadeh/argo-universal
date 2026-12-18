import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { vendorRegistryIds } from '../vendor';
import { inheritCheckoutTrust } from './checkout-trust';
import { cursorProjectFolder, trustCursorFolder } from './cursor-trust';

const { cursor } = vendorRegistryIds;

const TrustMarker = z.object({
  workspacePath: z.string(),
  trustMethod: z.string().optional(),
  sourceWorkspacePath: z.string().optional(),
});

type TrustMarker = z.infer<typeof TrustMarker>;

// Cursor keys its record by the folder's real path.
const markerOf = async (path: string, home: string): Promise<TrustMarker> =>
  TrustMarker.parse(
    JSON.parse(
      await readFile(
        join(
          cursorProjectFolder(await realpath(path), home),
          '.workspace-trusted',
        ),
        'utf8',
      ),
    ),
  );

type Folders = { home: string; projectPath: string; checkoutPath: string };

// A Project folder and the worktree Argo makes for a Session of it, which lives outside the Project.
async function folders(): Promise<Folders> {
  const home = await mkdtemp(join(tmpdir(), 'cursor-home-'));
  const root = await mkdtemp(join(tmpdir(), 'argo-'));
  const projectPath = join(root, 'code', 'app');

  const checkoutPath = join(
    root,
    'runtime',
    'worktrees',
    'project-1',
    'amber-otter-1',
  );

  await mkdir(projectPath, { recursive: true });
  await mkdir(checkoutPath, { recursive: true });

  return {
    home,
    projectPath: await realpath(projectPath),
    checkoutPath: await realpath(checkoutPath),
  };
}

it('trusts the Checkout it made for Cursor when the Project folder is trusted', async () => {
  const { home, projectPath, checkoutPath } = await folders();

  await trustCursorFolder(projectPath, home);
  await inheritCheckoutTrust({
    agent: cursor,
    projectPath,
    checkoutPath,
    home,
  });

  const marked = await markerOf(checkoutPath, home);

  expect([marked.trustMethod, marked.sourceWorkspacePath]).toStrictEqual([
    'inherited',
    projectPath,
  ]);
});

it('leaves the Checkout untrusted when the owner never trusted the Project', async () => {
  const { home, projectPath, checkoutPath } = await folders();

  await inheritCheckoutTrust({
    agent: cursor,
    projectPath,
    checkoutPath,
    home,
  });

  await expect(markerOf(checkoutPath, home)).rejects.toThrow('ENOENT');
});

it('trusts nothing for an Agent that asks about no folder', async () => {
  const { home, projectPath, checkoutPath } = await folders();

  await trustCursorFolder(projectPath, home);
  await inheritCheckoutTrust({
    agent: vendorRegistryIds.claude,
    projectPath,
    checkoutPath,
    home,
  });

  await expect(markerOf(checkoutPath, home)).rejects.toThrow('ENOENT');
});

// The main Checkout is the Project folder: the trust the owner gave already covers it.
it('writes no second record for a Checkout that is the Project folder', async () => {
  const { home, projectPath } = await folders();

  await trustCursorFolder(projectPath, home);
  await inheritCheckoutTrust({
    agent: cursor,
    projectPath,
    checkoutPath: projectPath,
    home,
  });

  expect((await markerOf(projectPath, home)).trustMethod).toBeUndefined();
});

// Cursor trusts a Project below a folder the owner trusted, so its Checkout takes that trust too.
it('trusts the Checkout when a folder above the Project is trusted', async () => {
  const { home, projectPath, checkoutPath } = await folders();
  const above = await realpath(join(projectPath, '..'));

  await trustCursorFolder(above, home);
  await inheritCheckoutTrust({
    agent: cursor,
    projectPath,
    checkoutPath,
    home,
  });

  expect((await markerOf(checkoutPath, home)).sourceWorkspacePath).toBe(
    projectPath,
  );
});

/*
 * Pressing Trust for a Checkout trusts the folder Argo keeps that Project's worktrees in, which Cursor
 * counts for every Checkout below it, so Argo writes no record of its own.
 */
it('writes nothing for a Checkout Cursor trusts through the worktrees folder', async () => {
  const { home, projectPath, checkoutPath } = await folders();

  await trustCursorFolder(join(checkoutPath, '..'), home);
  await inheritCheckoutTrust({
    agent: cursor,
    projectPath,
    checkoutPath,
    home,
  });

  await expect(markerOf(checkoutPath, home)).rejects.toThrow('ENOENT');
});

// A record Argo cannot write is no reason to fail the Session: the Agent asks the owner instead.
it('starts the Session anyway when it cannot write the record', async () => {
  const { home, projectPath, checkoutPath } = await folders();

  await trustCursorFolder(projectPath, home);
  await rm(checkoutPath, { recursive: true });

  await expect(
    inheritCheckoutTrust({ agent: cursor, projectPath, checkoutPath, home }),
  ).resolves.toBeUndefined();
});
