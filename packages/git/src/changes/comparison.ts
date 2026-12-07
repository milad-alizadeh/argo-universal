import { git } from '../git';
import {
  defaultRemote,
  headsPrefix,
  refName,
  remoteOf,
  remotesPrefix,
} from './refs';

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

// The main branch, and the named base branch's ref when the repository holds one.
async function mainComparisonRefs(
  projectCheckout: string,
  baseBranch: string | undefined,
): Promise<{ main: string | null; named: string | undefined }> {
  const branch = (
    await git(projectCheckout, ['branch', '--show-current'])
  ).trim();

  const refs = await branchUpstreams(projectCheckout);
  const main = branch ? (trackedUpstream(branch, refs) ?? branch) : null;
  const named = baseBranch ? baseRef(baseBranch, main, refs) : undefined;

  return { main, named: named === main ? undefined : named };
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

/*
 * The default comparison's branch: the named base branch, unless it forks from the Session before the main branch does.
 * Such a branch, like a snapshot of main that the Session's merged pull request went into and main has since left
 * behind, would count main's own later work as the Session's, so main stands (ADR-0052).
 */
async function defaultComparisonRef(
  checkout: string,
  { main, named }: { main: string | null; named: string | undefined },
): Promise<string | null> {
  if (!named || !main) return named ?? main;

  const [namedBase, mainBase] = await Promise.all([
    baseCommit(checkout, 'main', named),
    baseCommit(checkout, 'main', main),
  ]);

  if (namedBase === mainBase) return named;

  const earlier = (
    await git(checkout, ['merge-base', namedBase, mainBase])
  ).trim();

  return earlier === namedBase ? main : named;
}

// The comparison commit and the default comparison's branch name, including the remote when it tracks one.
export async function comparisonBase(
  selection: ChangesSelection,
): Promise<{ main: string | null; base: string }> {
  const main = await defaultComparisonRef(
    selection.checkout,
    await mainComparisonRefs(selection.projectCheckout, selection.baseBranch),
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
