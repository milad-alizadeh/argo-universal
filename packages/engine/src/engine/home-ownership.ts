import {
  FolderInUseError,
  lockDatabaseFolder,
  unlockDatabaseFolder,
} from '@repo/db';
import { releaseAgentGroups } from '../agents';
import { releaseShellGroups } from '../sessions';

export type RecordedGroupRelease = 'released' | 'unresolved' | 'ownedElsewhere';

// Recorded Agent and Background Task groups belong to the Engine holding the home's lock; another Engine's groups stay.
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
