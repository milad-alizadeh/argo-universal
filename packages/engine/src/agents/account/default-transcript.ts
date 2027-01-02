import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  accountIdOf,
  accountTranscriptsOf,
  transcriptOwnerOf,
} from '../vendor';
import {
  accountDirectoryOf,
  currentAccountHome,
  defaultAccountHome,
} from './account-home';
import { accountStore } from './account-stores';
import {
  copyTree,
  entryOf,
  firstLine,
  projectOfTranscript,
} from './transcript-copy';

/*
 * The Agent's own default directory has no link to its account's store: its transcript folder is the
 * terminal program's too, and stays as it was (ADR-0080). So a Session that ran there is found here, and
 * its transcript is copied to the store before a newer sign-in to the same account opens it.
 */

// The transcript goes last: until the store holds it, the Session is still found in the default directory.
const copyWithFolder = async (from: string, to: string): Promise<void> => {
  if (await entryOf(from)) await copyTree(from, to);
  await copyTree(`${from}.jsonl`, `${to}.jsonl`);
};

// Whether the transcript is the account's; one that names no owner is the default directory's account's.
const isOwnedBy = async (
  agent: string,
  file: string,
  accountId: string,
): Promise<boolean> => {
  const owner =
    transcriptOwnerOf(agent)?.(await firstLine(file)) ??
    (await accountIdOf(agent, accountDirectoryOf(defaultAccountHome)));

  return owner === accountId;
};

// The account new Sessions use, when it is not the default directory's and the transcript is its own.
const currentOwner = async (
  home: string,
  agent: string,
  file: string,
): Promise<string | undefined> => {
  const current = currentAccountHome(home, agent);

  if (current === defaultAccountHome) return undefined;
  const accountId = await accountIdOf(agent, accountDirectoryOf(current));

  return accountId && (await isOwnedBy(agent, file, accountId))
    ? accountId
    : undefined;
};

/*
 * Readies a transcript of the default directory to open, and answers the account directory to open it on:
 * the current one, with the transcript copied to its store, when the transcript is that account's; else the
 * default directory itself. None when the default directory does not hold it, or the Agent's transcripts
 * name no account.
 */
export async function bringDefaultTranscript(
  home: string,
  agent: string,
  transcript: string,
): Promise<string | undefined> {
  const folders = accountTranscriptsOf(agent);

  if (!folders || !transcriptOwnerOf(agent)) return undefined;

  const projects = join(homedir(), folders.defaultDirectory, folders.folder);
  const project = await projectOfTranscript(projects, transcript);

  if (!project) return undefined;

  const from = join(projects, project, transcript);
  const accountId = await currentOwner(home, agent, `${from}.jsonl`);

  if (!accountId) return defaultAccountHome;

  await copyWithFolder(
    from,
    join(
      accountStore(home, agent, accountId),
      folders.folder,
      project,
      transcript,
    ),
  );

  return currentAccountHome(home, agent);
}
