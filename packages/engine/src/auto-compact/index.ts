import type { AutoCompactSetting } from '@repo/contracts';
import type { Database } from '@repo/db';
import { serverSettings } from '@repo/db/schema';
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';

// When Sessions compact on their own (ADR-0081): off, leaving each Agent its default, until the person sets a count.
export function readAutoCompact(database: Database): AutoCompactSetting {
  const row = database.select().from(serverSettings).get();

  return { tokens: row?.autoCompactTokens ?? null };
}

export async function setAutoCompact(
  database: Database,
  writer: WriterActorRef,
  setting: AutoCompactSetting,
): Promise<AutoCompactSetting> {
  await writeDatabaseJobAndWaitForCommit(writer, new AutoCompactJob(setting));

  return readAutoCompact(database);
}

class AutoCompactJob implements WriterJob {
  public constructor(private readonly setting: AutoCompactSetting) {}

  public describe(): string {
    return 'change the Auto-compact setting';
  }

  public commit(transaction: StorageTransaction): void {
    const row = { singleton: 1, autoCompactTokens: this.setting.tokens };
    transaction
      .insert(serverSettings)
      .values(row)
      .onConflictDoUpdate({ target: serverSettings.singleton, set: row })
      .run();
  }
}
