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
import { copyTree, entryOf, firstLine, foldersIn } from './transcript-copy';

/*
 * The Agent's own default directory has no link to its account's store: its transcript folder is the
 * terminal program's too, and stays as it was (ADR-0080). So a Session that ran there is found here, and
 * its transcript is copied to the store before a newer sign-in to the same account opens it.
 */

type DefaultTranscript = { name: string; project: string; file: string };

const findIn = async (
  projects: string,
  transcript: string,
): Promise<DefaultTranscript | undefined> => {
  for (const name of await foldersIn(projects)) {
    const project = join(projects, name);
    const file = join(project, `${transcript}.jsonl`);

    if (await entryOf(file)) return { name, project, file };
  }

  return undefined;
};

// Copies the transcript and the folder beside it, unless the store already has one as new.
const copyToStore = async (
  { name, project, file }: DefaultTranscript,
  projects: string,
  transcript: string,
): Promise<void> => {
  const stored = join(projects, name);
  const storedFile = join(stored, `${transcript}.jsonl`);

  const [source, present] = await Promise.all([
    entryOf(file),
    entryOf(storedFile),
  ]);

  if (source && present && present.mtimeMs >= source.mtimeMs) return;

  // The transcript goes last: once it is there, a later open copies nothing more.
  const beside = join(project, transcript);

  if (await entryOf(beside)) await copyTree(beside, join(stored, transcript));
  await copyTree(file, storedFile);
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

/*
 * The account directory to open a transcript of the default directory on: the current one, with the
 * transcript copied to its store, when both are the same account; else the default directory itself.
 * None when the default directory does not hold it, or the Agent's transcripts name no account.
 */
export async function accountHomeOfDefaultTranscript(
  home: string,
  agent: string,
  transcript: string,
): Promise<string | undefined> {
  const folders = accountTranscriptsOf(agent);

  if (!folders || !transcriptOwnerOf(agent)) return undefined;

  const found = await findIn(
    join(homedir(), folders.defaultDirectory, folders.folder),
    transcript,
  );

  if (!found) return undefined;

  const current = currentAccountHome(home, agent);
  const accountId = await accountIdOf(agent, accountDirectoryOf(current));

  if (
    current === defaultAccountHome ||
    !accountId ||
    !(await isOwnedBy(agent, found.file, accountId))
  )
    return defaultAccountHome;

  const store = join(accountStore(home, agent, accountId), folders.folder);
  await copyToStore(found, store, transcript);

  return current;
}
