import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sessionComparisonSlotId } from '@repo/contracts/plugins/wire';
import { resolveExecutable } from '@repo/executables';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import { writeHookPlugins } from '#mocks/hook-plugins';
import { projectPath, type Host } from './session-changes-project.test.mocks';

const mergedFile = 'merged.txt';

const ownFile = 'own.txt';

const gitAt = (cwd: string, ...arguments_: string[]): void => {
  execFileSync(
    resolveExecutable('git'),
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      ...arguments_,
    ],
    { cwd },
  );
};

// A Plugin that names `branch` as every Session's base branch, or answers nothing when there is none.
const comparisonPlugin =
  (branch: string | undefined) =>
  (home: string): Promise<void> =>
    writeHookPlugins(home, [
      {
        id: 'forge',
        slots: [sessionComparisonSlotId],
        source: `
          export function register(argo) {
            argo.slots.register('${sessionComparisonSlotId}', ({ contexts }) =>
              Object.fromEntries(contexts.map(({ sessionId }) =>
                [sessionId, ${JSON.stringify(branch ? [{ branch }] : [])}])));
          }`,
      },
    ]);

// Work already merged into `feature` that main lacks, so comparing against main counts it too.
function mergeIntoFeature(project: string): void {
  const scratch = mkdtempSync(join(tmpdir(), 'argo-feature-'));

  onTestFinished(() => rmSync(scratch, { recursive: true, force: true }));
  const checkout = join(scratch, 'feature');

  gitAt(project, 'worktree', 'add', '-q', checkout, 'feature');
  writeFileSync(join(checkout, mergedFile), 'merged work\n');
  gitAt(checkout, 'add', mergedFile);
  gitAt(checkout, 'commit', '-q', '-m', 'Merged work');
  gitAt(project, 'worktree', 'remove', '--force', checkout);
}

async function featureSession(
  branch?: string,
): Promise<{ host: Host; sessionId: string }> {
  const host = await startAcpEngine({
    steps: [],
    installPlugins: comparisonPlugin(branch),
  });

  mergeIntoFeature(await projectPath(host));

  const created = await host.caller.session.new({
    ...emptySessionInput,
    checkout: { type: 'worktree', baseBranch: 'feature' },
  });

  const { checkout } = await waitForAcpSnapshot(
    host,
    created.sessionId,
    (value) => value.checkout.path !== '',
  );

  writeFileSync(join(checkout.path, ownFile), 'Session work\n');

  return { host, sessionId: created.sessionId };
}

it('compares a Session against the base branch a Plugin names', async () => {
  const { host, sessionId } = await featureSession('feature');

  expect(await host.caller.session.changes({ sessionId })).toEqual({
    mainBranch: 'feature',
    summary: { files: 1, additions: 1, deletions: 0 },
    files: [{ operation: 'add', path: ownFile, additions: 1, deletions: 0 }],
    nextCursor: null,
  });
  await expect(
    host.caller.session.diff({ sessionId, path: mergedFile }),
  ).rejects.toThrow(`No changed file ${mergedFile}`);
});

it("keeps the base branch's totals on the Session row when a Turn ends", async () => {
  const { host, sessionId } = await featureSession('feature');

  await host.caller.session.prompt({
    sessionId,
    prompt: [{ type: 'text', text: 'Work' }],
  });
  await waitForAcpSnapshot(host, sessionId, (value) => value.changes.files > 0);

  // The row is stored by the Writer after the read, so it is waited for.
  await expect
    .poll(async () => {
      const listed = await host.caller.session.list({ archived: false });

      return listed.sessions.find((row) => row.sessionId === sessionId)
        ?.changes;
    })
    .toEqual({ files: 1, additions: 1, deletions: 0 });
});

it('compares against the branch the Checkout forked from when no Plugin names a base branch', async () => {
  const { host, sessionId } = await featureSession();

  const changes = await host.caller.session.changes({ sessionId });

  expect(changes.mainBranch).toBe('feature');
  expect(changes.files.map(({ path }) => path)).toEqual([ownFile]);
});

it('still compares against another branch when one is asked for', async () => {
  const { host, sessionId } = await featureSession();

  const changes = await host.caller.session.changes({
    sessionId,
    comparison: { branch: 'main' },
  });

  // The default comparison's branch is named whatever is selected, so the Compare Against picker labels it the same.
  expect(changes.mainBranch).toBe('feature');
  expect(changes.files.map(({ path }) => path)).toEqual([mergedFile, ownFile]);
});

// A snapshot of main that main has since left behind with work the Session's branch already holds.
function leaveSnapshotBehind(project: string): void {
  gitAt(project, 'branch', 'snapshot');
  writeFileSync(join(project, mergedFile), 'later work on main\n');
  gitAt(project, 'add', mergedFile);
  gitAt(project, 'commit', '-q', '-m', 'Later work on main');
}

it('compares against main when the named base branch was left behind by main', async () => {
  const host = await startAcpEngine({
    steps: [],
    installPlugins: comparisonPlugin('snapshot'),
  });

  leaveSnapshotBehind(await projectPath(host));

  const { sessionId } = await host.caller.session.new({
    ...emptySessionInput,
    checkout: { type: 'worktree', baseBranch: 'main' },
  });

  await waitForAcpSnapshot(
    host,
    sessionId,
    (value) => value.checkout.path !== '',
  );

  expect(await host.caller.session.changes({ sessionId })).toEqual({
    mainBranch: 'main',
    summary: { files: 0, additions: 0, deletions: 0 },
    files: [],
    nextCursor: null,
  });
});
