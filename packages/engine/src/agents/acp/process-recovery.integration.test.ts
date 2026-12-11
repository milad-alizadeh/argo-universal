import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { recordAgentOwner } from '../../lib/terminal-owner-record';
import { releaseAgentGroups } from './process-recovery';

const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};

it('forgets a record whose pid now leads another group, without signalling it', async () => {
  const home = await mkdtemp(join(tmpdir(), 'argo-agent-recovery-'));

  const stranger = spawn('/bin/sleep', ['60'], {
    detached: true,
    stdio: 'ignore',
  });

  const pid = stranger.pid;

  try {
    if (pid === undefined) throw new Error('sleep did not start');

    await recordAgentOwner(home, { pid, token: randomUUID() });

    await releaseAgentGroups(home);

    expect(isRunning(pid)).toBe(true);
    expect(await readdir(join(home, 'agent-processes'))).toEqual([]);
  } finally {
    stranger.kill('SIGKILL');
    await rm(home, { recursive: true, force: true });
  }
});

it('keeps the record and throws when the group has members but no live leader', async () => {
  const home = await mkdtemp(join(tmpdir(), 'argo-agent-recovery-'));

  const leader = spawn('/bin/sh', ['-c', '/bin/sleep 60 & exit 0'], {
    detached: true,
    stdio: 'ignore',
  });

  const pid = leader.pid;

  try {
    if (pid === undefined) throw new Error('sh did not start');

    await once(leader, 'exit');
    await recordAgentOwner(home, { pid, token: randomUUID() });

    await expect(releaseAgentGroups(home)).rejects.toThrow(
      'Agent process group identity changed',
    );
    expect(await readdir(join(home, 'agent-processes'))).toHaveLength(1);
  } finally {
    if (pid !== undefined) process.kill(-pid, 'SIGKILL');
    await rm(home, { recursive: true, force: true });
  }
});
