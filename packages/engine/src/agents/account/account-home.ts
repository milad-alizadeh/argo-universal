import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { accountDirectoryVariable } from '../vendor';

// A second account lives in its own directory, so a Session already running keeps the one it started with (ADR-0080).
const homesRoot = (home: string, agent: string): string =>
  join(home, 'agents', 'account-homes', agent);

const currentPath = (home: string, agent: string): string =>
  join(homesRoot(home, agent), 'current');

const missing = (error: Error): boolean =>
  'code' in error && error.code === 'ENOENT';

export const accountHomeIsSet = (
  home: string | undefined,
  agent: string,
): boolean => home !== undefined && existsSync(currentPath(home, agent));

// The directory new processes use, over a saved launch variable. None until the person switches.
export async function accountHomeEnvironment(
  home: string,
  agent: string,
): Promise<Record<string, string>> {
  const variable = accountDirectoryVariable(agent);

  if (!variable) return {};

  const directory = await readCurrent(home, agent);

  return directory ? { [variable]: directory } : {};
}

export async function beginAnotherAccount(
  home: string,
  agent: string,
): Promise<void> {
  const variable = accountDirectoryVariable(agent);

  if (!variable)
    throw new Error(
      'This Agent cannot sign in with another account without stopping Sessions that are already running.',
    );

  const root = homesRoot(home, agent);
  const directory = join(root, randomUUID());

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const draft = join(root, 'current.next');

  await writeFile(draft, directory, { encoding: 'utf8', mode: 0o600 });
  await rename(draft, currentPath(home, agent));
}

async function readCurrent(
  home: string,
  agent: string,
): Promise<string | undefined> {
  const root = homesRoot(home, agent);

  try {
    const directory = (await readFile(currentPath(home, agent), 'utf8')).trim();

    return directory.startsWith(root + sep) ? directory : undefined;
  } catch (error) {
    if (error instanceof Error && missing(error)) return undefined;

    throw error;
  }
}
