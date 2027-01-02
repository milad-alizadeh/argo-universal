import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { vendorRegistryIds } from '../vendor';
import { homesRoot } from './account-home';
import {
  accountHomeOfTranscript,
  linkAccountStore,
  splitSharedTranscripts,
} from './account-stores';

const agent = vendorRegistryIds.claude;

const workAccount = 'work-account';

const personalAccount = 'personal-account';

let home = '';

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'argo-account-stores-')));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const signIn = async (name: string, accountUuid?: string): Promise<string> => {
  const directory = join(homesRoot(home, agent), name);
  await mkdir(directory, { recursive: true });

  if (accountUuid)
    await writeFile(
      join(directory, '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid } }),
    );

  return directory;
};

// A transcript Claude Code wrote for one account, its first line naming the account.
const transcript = (accountUuid: string): string =>
  `${JSON.stringify({ type: 'session-owner', accountUuid, sessionId: 's' })}\n{}\n`;

const projectOf = (directory: string): string =>
  join(directory, 'projects', 'checkout');

const listed = (directory: string): Promise<string[]> =>
  readdir(projectOf(directory)).then((names) => names.toSorted());

// The folders an earlier Argo left: one real transcript folder, which every other account directory linked to.
const sharedFolders = async (): Promise<{ work: string; personal: string }> => {
  const work = await signIn('work', workAccount);
  const personal = await signIn('personal', personalAccount);
  const signedOut = await signIn('signed-out');
  await mkdir(projectOf(work), { recursive: true });
  await writeFile(join(projectOf(work), 'w.jsonl'), transcript(workAccount));
  await writeFile(
    join(projectOf(work), 'p.jsonl'),
    transcript(personalAccount),
  );
  await writeFile(join(projectOf(work), 'old.jsonl'), '{}\n');
  await symlink(join(work, 'projects'), join(personal, 'projects'));
  await symlink(join(work, 'projects'), join(signedOut, 'projects'));

  return { work, personal };
};

it('gives each account only the transcripts its own Sessions wrote', async () => {
  const { work, personal } = await sharedFolders();

  await splitSharedTranscripts(home, agent);

  expect({
    work: await listed(work),
    personal: await listed(personal),
  }).toEqual({ work: ['old.jsonl', 'w.jsonl'], personal: ['p.jsonl'] });
});

it('deletes nothing when it splits the shared folder', async () => {
  const { work } = await sharedFolders();

  await splitSharedTranscripts(home, agent);

  expect(
    (await readdir(join(work, 'projects.before-split', 'checkout'))).toSorted(),
  ).toEqual(['old.jsonl', 'p.jsonl', 'w.jsonl']);
  expect(
    await readFile(
      join(homesRoot(home, agent), 'stores', 'split.json'),
      'utf8',
    ),
  ).toContain(join(work, 'projects'));
});

it("splits the Agent's own transcript folder an earlier Argo linked every account directory to", async () => {
  const cliDirectory = join(home, 'cli');
  vi.stubEnv('HOME', cliDirectory);
  const shared = join(cliDirectory, '.claude', 'projects');
  await mkdir(join(shared, 'checkout'), { recursive: true });
  await writeFile(
    join(cliDirectory, '.claude.json'),
    JSON.stringify({ oauthAccount: { accountUuid: workAccount } }),
  );
  await writeFile(
    join(shared, 'checkout', 'p.jsonl'),
    transcript(personalAccount),
  );
  await writeFile(join(shared, 'checkout', 'old.jsonl'), '{}\n');
  const personal = await signIn('personal', personalAccount);
  const work = await signIn('work', workAccount);
  await symlink(shared, join(personal, 'projects'));
  await symlink(shared, join(work, 'projects'));

  await splitSharedTranscripts(home, agent);

  expect({
    personal: await listed(personal),
    work: await listed(work),
    kept: (await readdir(join(shared, 'checkout'))).toSorted(),
  }).toEqual({
    personal: ['p.jsonl'],
    work: ['old.jsonl'],
    kept: ['old.jsonl', 'p.jsonl'],
  });
});

it('reuses the store of an account signed in to again', async () => {
  const first = await signIn('first', personalAccount);
  await linkAccountStore(home, agent, first);
  await mkdir(projectOf(first), { recursive: true });
  await writeFile(
    join(projectOf(first), 'p.jsonl'),
    transcript(personalAccount),
  );
  const again = await signIn('again', personalAccount);
  const other = await signIn('other', workAccount);

  await linkAccountStore(home, agent, again);
  await linkAccountStore(home, agent, other);

  expect({
    again: await listed(again),
    other: (await lstat(join(other, 'projects'))).isSymbolicLink()
      ? await readdir(join(other, 'projects'))
      : 'own folder',
  }).toEqual({ again: ['p.jsonl'], other: [] });
});

it("keeps a store's transcript that is newer than the one a directory brings", async () => {
  const first = await signIn('first', personalAccount);
  await linkAccountStore(home, agent, first);
  await mkdir(projectOf(first), { recursive: true });
  const again = await signIn('again', personalAccount);
  await mkdir(projectOf(again), { recursive: true });
  await writeFile(join(projectOf(again), 'p.jsonl'), 'older');
  await utimes(join(projectOf(again), 'p.jsonl'), 1, 1);
  await writeFile(join(projectOf(first), 'p.jsonl'), 'newer');

  await linkAccountStore(home, agent, again);

  expect(await readFile(join(projectOf(again), 'p.jsonl'), 'utf8')).toBe(
    'newer',
  );
});

// The stores hold `split.json` beside the account folders, named between the two accounts' ids.
it.each([
  {
    account: 'personal' as const,
    transcript: 'p',
    listed: 'before the split record',
  },
  {
    account: 'work' as const,
    transcript: 'w',
    listed: 'after the split record',
  },
])(
  'finds the account directory of a Session made before Sessions kept their account, $listed',
  async ({ account, transcript: name }) => {
    const directories = await sharedFolders();
    await splitSharedTranscripts(home, agent);

    expect(await accountHomeOfTranscript(home, agent, name)).toBe(
      directories[account],
    );
  },
);
