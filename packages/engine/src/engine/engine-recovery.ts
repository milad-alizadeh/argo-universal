import type { Database } from '@repo/db';
import { releaseAgentGroups } from '../agents';
import {
  attachmentsFolderIn,
  removeOrphanAttachments,
  removeUnusedBlobs,
} from '../blob';
import { recoverTerminals } from '../runs';
import {
  recoverAfterRestart,
  recoverArchivedCheckouts,
  recoverShells,
  releaseShellGroups,
} from '../sessions';

export type RecoveryInput = {
  database: Database;
  blobsFolder: string;
  home: string;
};

export async function recoverEngineAfterRestart(
  input: RecoveryInput,
): Promise<void> {
  await releaseAgentGroups(input.home);
  await releaseShellGroups(input.home);
  await recoverTerminals({ ...input, now: Date.now });
  await recoverShells(input);
  recoverAfterRestart(input.database);
  await recoverArchivedCheckouts(input.database);
  await removeUnusedBlobs(input);
  await removeOrphanAttachments({
    database: input.database,
    attachmentsFolder: attachmentsFolderIn(input.home),
  });
}
