import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { accountDirectoryVariable, accountIdOf } from '../vendor';

export const homesRoot = (home: string, agent: string): string =>
  join(home, 'agents', 'account-homes', agent);

const currentPath = (home: string, agent: string): string =>
  join(homesRoot(home, agent), 'current');

const missing = (error: Error): boolean =>
  'code' in error && error.code === 'ENOENT';

const readCurrent = (home: string, agent: string): string | undefined => {
  const root = homesRoot(home, agent);

  try {
    const directory = readFileSync(currentPath(home, agent), 'utf8').trim();

    return directory.startsWith(root + sep) ? directory : undefined;
  } catch (error) {
    if (error instanceof Error && missing(error)) return undefined;

    throw error;
  }
};

export const accountHomeIsSet = (
  home: string | undefined,
  agent: string,
): boolean => home !== undefined && readCurrent(home, agent) !== undefined;

// The account directory new processes use, once Argo has given the Agent one.
export const currentAccountDirectory = (
  home: string,
  agent: string,
): string | undefined => readCurrent(home, agent);

// An Agent's own account directory, which no variable names: the one it uses before Argo gives it another.
export const defaultAccountHome = 'default';

// The account directory new Sessions of the Agent use now.
export const currentAccountHome = (home: string, agent: string): string =>
  readCurrent(home, agent) ?? defaultAccountHome;

// The directory to read an account directory's files in; none for the Agent's own default.
export const accountDirectoryOf = (accountHome: string): string | undefined =>
  accountHome === defaultAccountHome ? undefined : accountHome;

/*
 * Whether an account directory is signed in to the account new Sessions use: the same directory, or another
 * one signed in to the same account again. Compared by the vendor's account id, never by email (ADR-0079).
 */
export async function onCurrentAccount(
  home: string,
  agent: string,
  accountHome: string,
): Promise<boolean> {
  const current = currentAccountHome(home, agent);

  if (current === accountHome) return true;

  const [own, signedIn] = await Promise.all([
    accountIdOf(agent, accountDirectoryOf(accountHome)),
    accountIdOf(agent, accountDirectoryOf(current)),
  ]);

  return own !== undefined && own === signedIn;
}

// The environment that points a process at an account directory: the Session's own, else the current one.
export function accountHomeEnvironment(
  home: string,
  agent: string,
  directory = readCurrent(home, agent),
): Record<string, string> {
  const variable = accountDirectoryVariable(agent);

  return variable && directory ? { [variable]: directory } : {};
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

  // Its transcript folder links to its account's store once the sign-in names the account (ADR-0080).
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const draft = join(root, 'current.next');

  await writeFile(draft, directory, { encoding: 'utf8', mode: 0o600 });
  await rename(draft, currentPath(home, agent));
}
