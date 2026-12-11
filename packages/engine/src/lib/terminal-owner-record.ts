import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { jsonCodec } from './json-codec';

const ownerOnlyMode = 0o600;

const ShellProcessRecord = z.strictObject({
  pid: z.number().int().positive(),
  token: z.string().uuid(),
  checkoutTerminal: z.literal(true).optional(),
});

type ShellProcessRecord = z.infer<typeof ShellProcessRecord>;

const syncDirectory = async (directory: string): Promise<void> => {
  const file = await open(directory, 'r');

  try {
    await file.sync();
  } finally {
    await file.close();
  }
};

const writeShellProcessRecord = async (
  path: string,
  record: ShellProcessRecord,
): Promise<void> => {
  const file = await open(`${path}.pending`, 'wx', ownerOnlyMode);

  try {
    await file.writeFile(JSON.stringify(record));
    await file.sync();
  } finally {
    await file.close();
  }

  await rename(`${path}.pending`, path);
  await syncDirectory(dirname(path));
};

// Background Tasks and checkout Terminals share the stored format, including records from older Servers.
type OwnerFolder = 'shell-processes' | 'agent-processes';

const shellOwners: OwnerFolder = 'shell-processes';

const agentOwners: OwnerFolder = 'agent-processes';

const StoredRecord = jsonCodec(ShellProcessRecord);

const Missing = z.object({ code: z.literal('ENOENT') });

async function recordOwner(
  home: string,
  directory: OwnerFolder,
  record: ShellProcessRecord,
): Promise<string> {
  const folder = join(home, directory);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const path = join(folder, `${record.token}.json`);
  await writeShellProcessRecord(path, record);

  return path;
}

export const recordTerminalOwner = (
  home: string,
  record: ShellProcessRecord,
): Promise<string> => recordOwner(home, shellOwners, record);

export const recordAgentOwner = (
  home: string,
  record: Omit<ShellProcessRecord, 'checkoutTerminal'>,
): Promise<string> => recordOwner(home, agentOwners, record);

export const forgetProcessOwner = (path: string): Promise<void> =>
  rm(path, { force: true });

async function recordNames(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (Missing.safeParse(error).success) return [];
    throw error;
  }
}

type StoredOwner = { path: string; record: ShellProcessRecord };

async function* owners(
  home: string,
  directory: OwnerFolder,
): AsyncGenerator<StoredOwner> {
  const folder = join(home, directory);

  for (const name of await recordNames(folder)) {
    if (!name.endsWith('.json') && !name.endsWith('.json.pending')) continue;
    const path = join(folder, name);
    const parsed = StoredRecord.safeParse(await readFile(path, 'utf8'));

    if (parsed.success) {
      yield { path, record: parsed.data };
    } else if (directory === agentOwners && name.endsWith('.pending')) {
      // Agent launch waits for the final record. A partial write owns no Agent.
      await forgetProcessOwner(path);
    } else {
      throw parsed.error;
    }
  }
}

export const terminalOwners = (home: string): AsyncGenerator<StoredOwner> =>
  owners(home, shellOwners);

export const agentProcessOwners = (home: string): AsyncGenerator<StoredOwner> =>
  owners(home, agentOwners);
