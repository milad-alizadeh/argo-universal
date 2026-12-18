import {
  FolderInUseError,
  lockDatabaseFolder,
  unlockDatabaseFolder,
} from '@repo/db';
import { releaseAgentGroups } from '../agents/acp/process-recovery';
import { releaseShellGroups } from '../sessions/shells/shell-record';

export type RecordedGroupRelease = 'released' | 'unresolved' | 'ownedElsewhere';

// The Agent and Background Task records belong to the Engine that holds the home's lock. While another Engine holds it,
// as when a second Supervisor's Engine could not open the database, those groups are running its Turns and stay.
export async function releaseRecordedGroups(
  home: string,
): Promise<RecordedGroupRelease> {
  try {
    lockDatabaseFolder(home);
  } catch (error) {
    if (error instanceof FolderInUseError) return 'ownedElsewhere';
    throw error;
  }

  try {
    const groups = await Promise.allSettled([
      releaseAgentGroups(home),
      releaseShellGroups(home),
    ]);

    return groups.every((group) => group.status === 'fulfilled')
      ? 'released'
      : 'unresolved';
  } finally {
    unlockDatabaseFolder(home);
  }
}
