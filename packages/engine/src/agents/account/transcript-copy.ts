import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  rename,
  stat,
  utimes,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

// Copying transcripts into an account's store: by copy only, so nothing an account wrote is ever lost (ADR-0080).

const isMissing = (error: Error): boolean =>
  'code' in error && error.code === 'ENOENT';

// What `read` answers, or `fallback` when the path it reads does not exist.
const orMissing = async <Value>(
  read: Promise<Value>,
  fallback: Value,
): Promise<Value> => {
  try {
    return await read;
  } catch (error) {
    if (error instanceof Error && isMissing(error)) return fallback;

    throw error;
  }
};

type Entry = Awaited<ReturnType<typeof lstat>>;

export const entryOf = (path: string): Promise<Entry | null> =>
  orMissing<Entry | null>(lstat(path), null);

// The folders in `folder`, skipping the files beside them, such as the split record in the stores.
export const foldersIn = async (folder: string): Promise<string[]> =>
  (await orMissing(readdir(folder, { withFileTypes: true }), []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

// The project folder in `projects` that holds a transcript, by name.
export const projectOfTranscript = async (
  projects: string,
  transcript: string,
): Promise<string | undefined> => {
  for (const project of await foldersIn(projects))
    if (await entryOf(join(projects, project, `${transcript}.jsonl`)))
      return project;

  return undefined;
};

export type Transcripts = {
  folder: string;
  owner: (firstLine: string) => string | undefined;
};

export const firstLine = async (file: string): Promise<string> => {
  const lines = createInterface({ input: createReadStream(file, 'utf8') });

  try {
    for await (const line of lines) return line;

    return '';
  } finally {
    lines.close();
  }
};

// Copied times keep whole milliseconds only, so times are compared at that precision.
const isAsNew = (present: Entry, source: Entry): boolean =>
  Math.round(Number(present.mtimeMs)) >= Math.round(Number(source.mtimeMs));

// Copies one file into the store, keeping its times; one already there that is as new is kept.
const copyKept = async (from: string, to: string): Promise<void> => {
  const source = await stat(from);
  const present = await entryOf(to);

  if (present && isAsNew(present, source)) return;

  const draft = `${to}.copy-${randomUUID()}`;
  await mkdir(dirname(to), { recursive: true, mode: 0o700 });
  await copyFile(from, draft);
  await utimes(draft, source.atime, source.mtime);
  await rename(draft, to);
};

export const copyTree = async (from: string, to: string): Promise<void> => {
  const entry = await lstat(from);

  if (entry.isSymbolicLink()) return;

  if (!entry.isDirectory()) return copyKept(from, to);
  await mkdir(to, { recursive: true, mode: 0o700 });

  for (const name of await readdir(from))
    await copyTree(join(from, name), join(to, name));
};

export type ProjectCopy = {
  project: string;
  stores: (accountId: string) => string;
  // The account of the directory that owns the real folder, for what names no owner.
  fallback: string | undefined;
  transcripts: Transcripts;
};

// The account each entry of one project folder belongs to: a transcript's own owner, its sibling folder's, or the fallback.
const projectOwners = async ({
  project,
  fallback,
  transcripts,
}: ProjectCopy): Promise<Map<string, string | undefined>> => {
  const owners = new Map<string, string | undefined>();
  const names = await readdir(project);

  for (const name of names.filter((item) => item.endsWith('.jsonl')))
    owners.set(
      name,
      transcripts.owner(await firstLine(join(project, name))) ?? fallback,
    );

  // A folder beside a transcript, named by its Session, goes with the transcript.
  for (const name of names)
    if (!owners.has(name))
      owners.set(name, owners.get(`${name}.jsonl`) ?? fallback);

  return owners;
};

export const copyProject = async (
  copy: ProjectCopy,
  name: string,
): Promise<void> => {
  const owners = await projectOwners(copy);

  for (const [entry, owner] of owners)
    if (owner)
      await copyTree(
        join(copy.project, entry),
        join(copy.stores(owner), name, entry),
      );
};
