import { git } from '../git';
import {
  asRef,
  defaultRemote,
  headsPrefix,
  refName,
  remoteOf,
  remotesPrefix,
} from './refs';

const listRefsCommand = 'for-each-ref';

// The default counts only the Checkout's own work; explicit comparisons keep their selected ref.
export type Comparison = 'main' | 'uncommitted' | { branch: string };

/*
 * Which Checkout to read, and what to compare it against; the main comparison when none is given. The main comparison
 * follows whichever of `baseBranch` (the branch a Plugin names, such as its pull request's base), `forkBranch` (the
 * branch the Checkout was created from) and the repository's default branch the Checkout forked from most recently.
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

const branchRefs = (
  branch: string | undefined,
  main: string | null,
): string[] => (branch ? [remoteRef(branch, main), asRef(branch)] : []);

/*
 * The refs the default comparison may follow, in precedence order: the named base branch, the branch the Checkout was
 * created from, then the repository's default branch, each on the remote first and then locally. The default branch
 * names the remote the others are looked for on.
 */
async function comparisonCandidates(
  projectCheckout: string,
  selection: ChangesSelection,
): Promise<string[]> {
  const refs = await branchUpstreams(projectCheckout);
  const main = await defaultBranchRef(projectCheckout, refs);

  const candidates = [
    ...branchRefs(selection.baseBranch, main),
    ...branchRefs(selection.forkBranch, main),
    ...defaultBranchRefs(refs, main),
  ];

  return [...new Set(candidates)].filter((ref) => refs.has(ref));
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

// The local branches a repository's default branch goes by when origin names none.
const defaultBranchNames = ['main', 'master'];

// Each local default branch's upstream first, then the branch, then origin's branch of that name.
function defaultBranchRefs(
  refs: ReadonlyMap<string, string>,
  origin: string | null,
): string[] {
  const named = defaultBranchNames.flatMap((name) => [
    trackedUpstream(name, refs),
    `${remotesPrefix}${defaultRemote}/${name}`,
    `${headsPrefix}${name}`,
  ]);

  return [origin, ...named].filter(
    (ref): ref is string => ref !== null && ref !== undefined && refs.has(ref),
  );
}

/*
 * The repository's default branch: the branch origin names as its default, else `main` or `master`, on its remote when
 * it has one. Never the branch the main Checkout has checked out, so what a person checks out there moves no Session's
 * Changes; none when the repository has no such branch.
 */
export async function defaultBranchRef(
  projectCheckout: string,
  refs: ReadonlyMap<string, string>,
): Promise<string | null> {
  const origin = await originDefaultRef(projectCheckout, refs);

  return defaultBranchRefs(refs, origin ?? null)[0] ?? null;
}

const remoteRef = (branch: string, main: string | null): string =>
  `${remotesPrefix}${remoteOf(main) ?? defaultRemote}/${branch}`;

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
  const ref = asRef(branch);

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

  if (!branch)
    throw new Error('The repository has no branch to compare against');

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

// How many of the Checkout's commits the ref lacks, the fewer the nearer it forked; none when git cannot tell.
const commitsAhead = (checkout: string, ref: string): Promise<number | null> =>
  git(checkout, ['rev-list', '--count', `${ref}..HEAD`]).then(
    (stdout) => Number(stdout.trim()),
    () => null,
  );

/*
 * The candidate the Checkout forked from most recently, so the default comparison counts only the Checkout's own work,
 * as Claude Code's diff does: a stale local main, a named base or a created-from branch that main has since moved past,
 * or a branch the Checkout was rebased away from all fork earlier and stand down. A tie keeps the earlier candidate.
 */
async function defaultComparisonRef(
  checkout: string,
  candidates: string[],
): Promise<string | null> {
  const ahead = await Promise.all(
    candidates.map((ref) => commitsAhead(checkout, ref)),
  );

  let nearest: string | null = null;
  let fewest = Number.POSITIVE_INFINITY;

  for (const [index, count] of ahead.entries())
    if (count !== null && count < fewest) {
      fewest = count;
      nearest = candidates[index] ?? null;
    }

  return nearest;
}

// The comparison commit and the default comparison's branch name, including the remote when it tracks one.
export async function comparisonBase(
  selection: ChangesSelection,
): Promise<{ main: string | null; base: string }> {
  const main = await defaultComparisonRef(
    selection.checkout,
    await comparisonCandidates(selection.projectCheckout, selection),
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
