import {
  commandOfProcessGroupLeader,
  hasLiveProcessGroup,
  isLedByAnotherCommand,
  releaseProcessGroup,
} from '@repo/process/group';
import {
  agentProcessOwners,
  forgetProcessOwner,
} from '../../lib/terminal-owner-record';

export async function releaseAgentGroups(home: string): Promise<void> {
  for await (const { path, record } of agentProcessOwners(home)) {
    await releaseRecordedAgentGroup(record.pid, record.token);
    await forgetProcessOwner(path);
  }
}

async function releaseRecordedAgentGroup(
  pid: number,
  token: string,
): Promise<void> {
  if (!hasLiveProcessGroup(pid)) return;

  if (isLedByAnotherCommand(pid, token)) return;

  if (!commandOfProcessGroupLeader(pid)?.endsWith(token))
    throw new Error('Agent process group identity changed');

  if ((await releaseProcessGroup(pid)) !== 'released')
    throw new Error('Agent process group did not stop');
}
