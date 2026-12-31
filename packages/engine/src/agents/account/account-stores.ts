import { randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  readdir,
  readlink,
  realpath,
  rename,
  rmdir,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import {
  accountIdOf,
  accountTranscriptsOf,
  transcriptOwnerOf,
} from '../vendor';
import { currentAccountDirectory, homesRoot } from './account-home';
import {
  copyProject,
  copyTree,
  entryOf,
  orMissing,
  type Transcripts,
} from './transcript-copy';

/*
 * Each Agent account keeps its Session transcripts in one store, named by the vendor's id for the account
 * (ADR-0080). Every account directory signed in to that account links its transcript folder to the store,
 * so signing in again reuses it, and no two accounts ever read each other's history.
 */

const storesFolder = 'stores';

// Written once the shared folders an earlier Argo linked are split, with each directory's link before it.
const splitRecord = 'split.json';

// The name a directory's own transcript folder keeps after the split copied it into the stores.
const keptName = (folder: string): string => `${folder}.before-split`;

const accountStore = (home: string, agent: string, accountId: string): string =>
  join(homesRoot(home, agent), storesFolder, accountId);

// Points `folder` at `target` in one step: a new link renamed over the old one, or over an empty folder.
const pointAt = async (folder: string, target: string): Promise<void> => {
  const draft = `${folder}.link-${randomUUID()}`;
  await symlink(target, draft, 'dir');
  const existing = await entryOf(folder);

  if (existing?.isDirectory()) await rmdir(folder);
  await rename(draft, folder);
};

const isEmptyFolder = async (folder: string): Promise<boolean> =>
  (await readdir(folder)).length === 0;

const resolved = (path: string): Promise<string | null> =>
  realpath(path).catch((): null => null);

const linksTo = async (folder: string, target: string): Promise<boolean> =>
  (await resolved(folder)) === (await realpath(target));

// Moves a directory's own folder aside, under a name no process uses, so the link can take its place.
const setAsideOwn = async (folder: string): Promise<void> => {
  await rename(folder, `${folder}.before-store-${randomUUID()}`);
};

/*
 * Links an account directory's transcript folder to its account's store before a process uses it. A folder
 * the directory already has is the same account's, so it is copied into the store and kept beside the link.
 * A directory whose account has no id keeps its own folder.
 */
export async function linkAccountStore(
  home: string,
  agent: string,
  directory: string,
): Promise<void> {
  const transcripts = accountTranscriptsOf(agent);
  const accountId = await accountIdOf(agent, directory);

  if (!transcripts || !accountId) return;

  const store = join(accountStore(home, agent, accountId), transcripts.folder);

  await mkdir(store, { recursive: true, mode: 0o700 });
  await linkFolder(join(directory, transcripts.folder), store);
}

// Points a transcript folder at its store, copying a folder of its own in first and keeping it.
const linkFolder = async (folder: string, store: string): Promise<void> => {
  const existing = await entryOf(folder);

  if (existing?.isSymbolicLink() && (await linksTo(folder, store))) return;

  if (existing?.isDirectory() && !(await isEmptyFolder(folder))) {
    await copyTree(folder, store);
    await setAsideOwn(folder);
  }

  await pointAt(folder, store);
};

type AccountDirectory = { path: string; accountId: string | undefined };

// One Agent's account directories and what the split reads in them.
type Split = Transcripts & {
  home: string;
  agent: string;
  defaultDirectory: string;
};

const storeFolder = (split: Split, accountId: string): string =>
  join(accountStore(split.home, split.agent, accountId), split.folder);

// The folders in `folder`, skipping the files beside them, such as the split record in the stores.
const foldersIn = async (folder: string): Promise<string[]> =>
  (await orMissing(readdir(folder, { withFileTypes: true }), []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const accountDirectories = async (
  home: string,
  agent: string,
): Promise<AccountDirectory[]> => {
  const root = homesRoot(home, agent);

  const directories = (await foldersIn(root)).filter(
    (name) => name !== storesFolder,
  );

  return Promise.all(
    directories.map(async (name) => {
      const path = join(root, name);

      return { path, accountId: await accountIdOf(agent, path) };
    }),
  );
};

// Copies one real transcript folder into the stores of the accounts its transcripts name.
const copyFolder = async (
  split: Split,
  folder: string,
  accountId: string | undefined,
): Promise<void> => {
  if (!(await entryOf(folder))?.isDirectory()) return;

  for (const project of await foldersIn(folder))
    await copyProject(
      {
        project: join(folder, project),
        stores: (owner) => storeFolder(split, owner),
        fallback: accountId,
        transcripts: split,
      },
      project,
    );
};

const copyOwnFolder = (
  split: Split,
  { path, accountId }: AccountDirectory,
): Promise<void> => copyFolder(split, join(path, split.folder), accountId);

// The real folders outside the account directories that their links name: an earlier Argo linked the first switch to the Agent's own.
const outsideFolders = async (
  split: Split,
  directories: AccountDirectory[],
): Promise<string[]> => {
  const root = await resolved(homesRoot(split.home, split.agent));

  if (!root) return [];

  const targets = await Promise.all(
    directories.map((directory) =>
      resolved(join(directory.path, split.folder)),
    ),
  );

  return [
    ...new Set(
      targets.filter(
        (target): target is string =>
          target !== null && !target.startsWith(root + sep),
      ),
    ),
  ];
};

// The account a folder outside the account directories belongs to: its own directory's, or the Agent's own default.
const outsideAccount = (
  split: Split,
  folder: string,
): Promise<string | undefined> => {
  const directory = dirname(folder);

  return accountIdOf(
    split.agent,
    directory === join(homedir(), split.defaultDirectory)
      ? undefined
      : directory,
  );
};

const copyOutsideFolders = async (
  split: Split,
  directories: AccountDirectory[],
): Promise<void> => {
  for (const folder of await outsideFolders(split, directories))
    await copyFolder(split, folder, await outsideAccount(split, folder));
};

// Keeps a directory's own folder beside it under another name, or reads where its link pointed.
const setAside = async (folder: string, kept: string): Promise<string> => {
  if ((await lstat(folder)).isSymbolicLink()) return readlink(folder);
  await rename(folder, kept);

  return kept;
};

// Links one directory to its account's store, and answers what its folder was before.
const relink = async (
  split: Split,
  { path, accountId }: AccountDirectory,
): Promise<string | undefined> => {
  const folder = join(path, split.folder);

  if (!accountId || !(await entryOf(folder))) return undefined;

  const store = storeFolder(split, accountId);
  await mkdir(store, { recursive: true, mode: 0o700 });
  const before = await setAside(folder, join(path, keptName(split.folder)));
  await pointAt(folder, store);

  return before;
};

const relinkAll = async (
  split: Split,
  directories: AccountDirectory[],
): Promise<Record<string, string | undefined>> => {
  const links: Record<string, string | undefined> = {};

  for (const directory of directories)
    links[directory.path] = await relink(split, directory);

  return links;
};

const writeRecord = async (
  record: string,
  links: Record<string, string | undefined>,
): Promise<void> => {
  await mkdir(join(record, '..'), { recursive: true, mode: 0o700 });
  await writeFile(
    record,
    JSON.stringify({ splitAt: new Date().toISOString(), links }, null, 2),
    { encoding: 'utf8', mode: 0o600 },
  );
};

/*
 * Splits the transcript folders an earlier Argo shared across accounts. Every transcript is copied into the
 * store of the account its first line names; one that names none, and the folders beside transcripts, go
 * to the account of the directory that owns the real folder. Nothing is deleted: each real folder stays
 * beside its directory's new link, and `split.json` records every link before the split. It runs once, at
 * start, before any Agent process uses these directories.
 */
export async function splitSharedTranscripts(
  home: string,
  agent: string,
): Promise<void> {
  const folders = accountTranscriptsOf(agent);
  const owner = transcriptOwnerOf(agent);
  const record = join(homesRoot(home, agent), storesFolder, splitRecord);

  if (!folders || !owner || (await entryOf(record))) return;

  const split: Split = { home, agent, ...folders, owner };
  const directories = await accountDirectories(home, agent);

  await copyOutsideFolders(split, directories);

  for (const directory of directories) await copyOwnFolder(split, directory);
  await writeRecord(record, await relinkAll(split, directories));
}

// The account whose store holds a transcript: a Session made before Sessions kept their account.
const transcriptAccount = async (
  home: string,
  agent: string,
  { folder, transcript }: { folder: string; transcript: string },
): Promise<string | undefined> => {
  const stores = join(homesRoot(home, agent), storesFolder);

  for (const accountId of await foldersIn(stores))
    for (const project of await foldersIn(join(stores, accountId, folder)))
      if (
        await entryOf(
          join(stores, accountId, folder, project, `${transcript}.jsonl`),
        )
      )
        return accountId;

  return undefined;
};

const latestUsed = async (
  directories: string[],
): Promise<string | undefined> => {
  const used = await Promise.all(
    directories.map(async (path) => ({ path, at: (await stat(path)).mtimeMs })),
  );

  return used.toSorted((left, right) => right.at - left.at)[0]?.path;
};

/*
 * The account directory a Session made before Sessions kept their account belongs to: one signed in to the
 * account whose store holds its transcript, the current one when it is. None when no store holds it.
 */
export async function accountHomeOfTranscript(
  home: string,
  agent: string,
  transcript: string,
): Promise<string | undefined> {
  const folders = accountTranscriptsOf(agent);

  if (!folders) return undefined;

  const accountId = await transcriptAccount(home, agent, {
    folder: folders.folder,
    transcript,
  });

  if (!accountId) return undefined;

  const matching = (await accountDirectories(home, agent))
    .filter((directory) => directory.accountId === accountId)
    .map((directory) => directory.path);

  const current = currentAccountDirectory(home, agent);

  return current && matching.includes(current) ? current : latestUsed(matching);
}
