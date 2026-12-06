import { git } from '../git';

const headsPrefix = 'refs/heads/';

const remotesPrefix = 'refs/remotes/';

const listRefsCommand = 'for-each-ref';

// The default follows the main Checkout branch's upstream when available; explicit comparisons keep their selected ref.
export type Comparison = 'main' | 'uncommitted' | { branch: string };

/*
 * Which Checkout to read, and what to compare it against; the main comparison when none is given. `baseBranch` names the
 * branch the Session's work merges into, such as a pull request's base; the main comparison then follows it, on the
 * main branch's remote when it has one there, in place of the main Checkout's branch.
 */
export type ChangesSelection = {
  checkout: string;
  projectCheckout: string;
  comparison?: Comparison;
  baseBranch?: string;
};

// Whether a comparison is the default one, the only comparison a named base branch moves.
export const followsBaseBranch = (comparison?: Comparison): boolean =>
  comparison === undefined || comparison === 'main';

const upstreamPair = (line: string): [string, string] => {
  const [ref = '', upstream = ''] = line.split('\t');

  return [ref, upstream];
};

async function branchUpstreams(checkout: string): Promise<Map<string, string>> {
  const output = await git(checkout, [
    listRefsCommand,
    '--format=%(refname)%09%(upstream)',
    headsPrefix,
    remotesPrefix,
  ]);

  return new Map(output.split('\n').map(upstreamPair));
}

const defaultRemote = 'origin';

async function mainComparisonRef(
  projectCheckout: string,
  baseBranch: string | undefined,
): Promise<string | null> {
  const branch = (
    await git(projectCheckout, ['branch', '--show-current'])
  ).trim();

  const refs = await branchUpstreams(projectCheckout);
  const main = branch ? (trackedUpstream(branch, refs) ?? branch) : null;

  return (baseBranch && baseRef(baseBranch, main, refs)) ?? main;
}

// The base branch on the main branch's remote, else the local branch; undefined when the repository has neither.
function baseRef(
  baseBranch: string,
  main: string | null,
  refs: ReadonlyMap<string, string>,
): string | undefined {
  const remote = `${remotesPrefix}${remoteOf(main) ?? defaultRemote}/${baseBranch}`;

  if (refs.has(remote)) return remote;

  return refs.has(`${headsPrefix}${baseBranch}`) ? baseBranch : undefined;
}

// The remote a remote-tracking ref belongs to, such as `origin` for `refs/remotes/origin/main`.
function remoteOf(ref: string | null): string | undefined {
  if (!ref?.startsWith(remotesPrefix)) return undefined;

  return ref.slice(remotesPrefix.length).split('/')[0];
}

function trackedUpstream(
  branch: string,
  refs: ReadonlyMap<string, string>,
): string | undefined {
  const upstream = refs.get(`${headsPrefix}${branch}`);

  return upstream && refs.has(upstream) ? upstream : undefined;
}

async function baseCommit(
  checkout: string,
  comparison: Comparison,
  main: string | null,
): Promise<string> {
  if (comparison === 'uncommitted') return 'HEAD';
  const branch = comparisonBranchName(comparison, main);
  const ref = branch.startsWith('refs/') ? branch : `${headsPrefix}${branch}`;

  // The branch check and the merge-base run together; a missing branch reports as such, not as git's merge-base error.
  const mergeBase = git(checkout, ['merge-base', ref, 'HEAD']);

  mergeBase.catch(() => {});
  await requireBranch(checkout, ref, branch);

  return (await mergeBase).trim();
}

function comparisonBranchName(
  comparison: Exclude<Comparison, 'uncommitted'>,
  main: string | null,
): string {
  const branch = comparison === 'main' ? main : comparison.branch;

  if (!branch) throw new Error('The main Checkout has no branch');

  return branch;
}

async function requireBranch(
  checkout: string,
  ref: string,
  branch: string,
): Promise<void> {
  const local = (
    await git(checkout, [
      listRefsCommand,
      '--format=%(refname)',
      headsPrefix,
      remotesPrefix,
    ])
  ).split('\n');

  if (!local.includes(ref)) throw new Error(`No branch ${branch}`);
}

// The comparison commit and the default comparison's branch name, including the remote when it tracks one.
export async function comparisonBase(
  selection: ChangesSelection,
): Promise<{ main: string | null; base: string }> {
  const main = await mainComparisonRef(
    selection.projectCheckout,
    selection.baseBranch,
  );

  const base = await baseCommit(
    selection.checkout,
    selection.comparison ?? 'main',
    main,
  );

  return { main: branchLabel(main), base };
}

const branchLabel = (ref: string | null): string | null =>
  ref?.startsWith('refs/') ? ref.slice(refPrefix(ref).length) : ref;

// The branches a Checkout can be compared against: local and remote-tracking, by name and full ref.
export async function listComparisonBranches(
  checkout: string,
): Promise<{ name: string; ref: string }[]> {
  const lines = (
    await git(checkout, [
      listRefsCommand,
      '--format=%(refname)%09%(symref)',
      headsPrefix,
      remotesPrefix,
    ])
  ).split('\n');

  return lines
    .flatMap(comparisonBranch)
    .sort((left, right) => left.name.localeCompare(right.name));
}

function comparisonBranch(line: string): { ref: string; name: string }[] {
  const [ref, symref] = line.split('\t');

  if (!ref || symref) return [];
  const prefix = refPrefix(ref);

  return [{ ref, name: ref.slice(prefix.length) }];
}

function refPrefix(ref: string): string {
  return ref.startsWith(headsPrefix) ? headsPrefix : remotesPrefix;
}
