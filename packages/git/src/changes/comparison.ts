import { git } from '../git';
import {
  defaultRemote,
  headsPrefix,
  refName,
  remoteOf,
  remotesPrefix,
} from './refs';

const listRefsCommand = 'for-each-ref';

// The default follows the repository's default branch, as origin names it; explicit comparisons keep their selected ref.
export type Comparison = 'main' | 'uncommitted' | { branch: string };

/*
 * Which Checkout to read, and what to compare it against; the main comparison when none is given. The main comparison
 * follows the branch the Session's work merges into, in place of the default branch: `baseBranch`, the branch a Plugin
 * names, such as its pull request's base, else `forkBranch`, the branch the Checkout forked from.
 */
export type ChangesSelection = {
  checkout: string;
  projectCheckout: string;
  comparison?: Comparison;
  baseBranch?: string;
  forkBranch?: string;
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

// The default branch, and the refs of the named base and the forked branch, each when the repository holds another one.
type ComparisonRefs = {
  main: string | null;
  base: string | undefined;
  fork: string | undefined;
};

async function comparisonRefs(
  projectCheckout: string,
  selection: ChangesSelection,
): Promise<ComparisonRefs> {
  const refs = await branchUpstreams(projectCheckout);
  const main = await defaultBranchRef(projectCheckout, refs);

  const other = (ref: string | undefined): string | undefined =>
    ref === main ? undefined : ref;

  return {
    main,
    base: other(
      selection.baseBranch && baseRef(selection.baseBranch, main, refs),
    ),
    fork: other(
      selection.forkBranch && forkRef(selection.forkBranch, main, refs),
    ),
  };
}

const originHead = `${remotesPrefix}${defaultRemote}/HEAD`;

// The branch origin names as its default, while Git still tracks what it points at.
async function originDefaultRef(
  projectCheckout: string,
  refs: ReadonlyMap<string, unknown>,
): Promise<string | undefined> {
  const target = await git(projectCheckout, [
    'symbolic-ref',
    '--quiet',
    originHead,
  ]).then(
    (stdout): string => stdout.trim(),
    (): string => '',
  );

  return target && refs.has(target) ? target : undefined;
}

/*
 * The branch a Session's work merges into when nothing names one: the repository's default branch, as origin names it,
 * else the main Checkout's branch, on its remote when it tracks one. A Checkout on a detached HEAD names none.
 */
export async function defaultBranchRef(
  projectCheckout: string,
  refs: ReadonlyMap<string, string>,
): Promise<string | null> {
  const origin = await originDefaultRef(projectCheckout, refs);

  if (origin) return origin;

  const branch = (
    await git(projectCheckout, ['branch', '--show-current'])
  ).trim();

  return branch ? (trackedUpstream(branch, refs) ?? branch) : null;
}

const remoteRef = (branch: string, main: string | null): string =>
  `${remotesPrefix}${remoteOf(main) ?? defaultRemote}/${branch}`;

// The first of the candidate refs the repository holds, read as given: a remote ref in full, a local branch by name.
const firstRef = (
  candidates: string[],
  refs: ReadonlyMap<string, string>,
): string | undefined =>
  candidates.find((candidate) =>
    refs.has(
      candidate.startsWith('refs/') ? candidate : `${headsPrefix}${candidate}`,
    ),
  );

// A named base branch is the remote's first, since that is what a pull request targets (ADR-0052).
const baseRef = (
  baseBranch: string,
  main: string | null,
  refs: ReadonlyMap<string, string>,
): string | undefined =>
  firstRef([remoteRef(baseBranch, main), baseBranch], refs);

// A forked branch is the local one first, since that is the branch the Checkout was cut from.
const forkRef = (
  forkBranch: string,
  main: string | null,
  refs: ReadonlyMap<string, string>,
): string | undefined =>
  firstRef([forkBranch, remoteRef(forkBranch, main)], refs);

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

// The named base branch, then the forked branch, then the default branch; a named base main has left behind stands down (ADR-0052).
async function defaultComparisonRef(
  checkout: string,
  { main, base, fork }: ComparisonRefs,
): Promise<string | null> {
  const named =
    base && main && (await leftBehindByMain(checkout, base, main))
      ? undefined
      : base;

  return named ?? fork ?? main;
}

const forkPoint = (checkout: string, branch: string): Promise<string | null> =>
  baseCommit(checkout, 'main', branch).catch(() => null);

// Whether the branch forks from the Session before main does, or shares no history with it while main does.
async function leftBehindByMain(
  checkout: string,
  branch: string,
  main: string,
): Promise<boolean> {
  const [branchFork, mainFork] = await Promise.all([
    forkPoint(checkout, branch),
    forkPoint(checkout, main),
  ]);

  if (!mainFork || branchFork === mainFork) return false;

  if (!branchFork) return true;

  const olderFork = (
    await git(checkout, ['merge-base', branchFork, mainFork])
  ).trim();

  return olderFork === branchFork;
}

// The comparison commit and the default comparison's branch name, including the remote when it tracks one.
export async function comparisonBase(
  selection: ChangesSelection,
): Promise<{ main: string | null; base: string }> {
  const main = await defaultComparisonRef(
    selection.checkout,
    await comparisonRefs(selection.projectCheckout, selection),
  );

  const base = await baseCommit(
    selection.checkout,
    selection.comparison ?? 'main',
    main,
  );

  return { main: branchLabel(main), base };
}

const branchLabel = (ref: string | null): string | null =>
  ref?.startsWith('refs/') ? refName(ref) : ref;
