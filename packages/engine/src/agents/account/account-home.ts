import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { accountDirectoryVariable, accountTranscriptsOf } from '../vendor';

const homesRoot = (home: string, agent: string): string =>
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

export function accountHomeEnvironment(
  home: string,
  agent: string,
): Record<string, string> {
  const variable = accountDirectoryVariable(agent);

  if (!variable) return {};

  const directory = readCurrent(home, agent);

  return directory ? { [variable]: directory } : {};
}

// The new directory's transcript folder is the previous account's, so a Session started on any account resumes on the next.
const shareTranscripts = async (
  home: string,
  agent: string,
  next: { directory: string; chosen: string | undefined },
): Promise<void> => {
  const transcripts = accountTranscriptsOf(agent);

  if (!transcripts) return;

  // Before Argo's first switch, new processes use the directory the launch environment names, or the Agent's own default.
  const previous =
    readCurrent(home, agent) ??
    (next.chosen || join(homedir(), transcripts.defaultDirectory));

  const shared = join(previous, transcripts.folder);

  await mkdir(shared, { recursive: true, mode: 0o700 });
  await symlink(
    await realpath(shared),
    join(next.directory, transcripts.folder),
    'dir',
  );
};

export async function beginAnotherAccount(
  home: string,
  agent: string,
  launchEnvironment: Readonly<Record<string, string>>,
): Promise<void> {
  const variable = accountDirectoryVariable(agent);

  if (!variable)
    throw new Error(
      'This Agent cannot sign in with another account without stopping Sessions that are already running.',
    );

  const root = homesRoot(home, agent);
  const directory = join(root, randomUUID());

  await mkdir(directory, { recursive: true, mode: 0o700 });
  await shareTranscripts(home, agent, {
    directory,
    chosen: launchEnvironment[variable],
  });
  const draft = join(root, 'current.next');

  await writeFile(draft, directory, { encoding: 'utf8', mode: 0o600 });
  await rename(draft, currentPath(home, agent));
}
