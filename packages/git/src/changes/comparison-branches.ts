import { git } from '../git';
import { defaultBranchRef } from './comparison';
import {
  defaultRemote,
  headsPrefix,
  refName,
  remoteOf,
  remotesPrefix,
} from './refs';

// How many branches beyond the pinned ones the list offers, newest commit first.
export const recentComparisonBranchLimit = 20;

export type ComparisonBranch = { name: string; ref: string };

// Where the branches are read: the Session's Checkout, the Project Checkout the default branch is read from, and the branches the default comparison may follow.
export type BranchesSelection = {
  checkout: string;
  projectCheckout: string;
  baseBranch?: string;
  forkBranch?: string;
};

// One line of `for-each-ref`: the ref, whether it is symbolic, the upstream it follows if any, and its commit's date.
type RefRecord = {
  ref: string;
  symbolic: boolean;
  upstream: string | undefined;
  date: number;
};

// A line as its record, or none for the empty last line.
function parsedRef(line: string): RefRecord[] {
  const [ref = '', symref = '', upstream = '', date = ''] = line.split('\t');

  if (!ref) return [];

  return [
    {
      ref,
      symbolic: symref !== '',
      upstream: upstream || undefined,
      date: Number(date),
    },
  ];
}

async function readRefs(checkout: string): Promise<Map<string, RefRecord>> {
  const output = await git(checkout, [
    'for-each-ref',
    '--format=%(refname)%09%(symref)%09%(upstream)%09%(committerdate:unix)',
    headsPrefix,
    remotesPrefix,
  ]);

  return new Map(
    output
      .split('\n')
      .flatMap(parsedRef)
      .map((record) => [record.ref, record]),
  );
}

const currentBranch = async (checkout: string): Promise<string> =>
  (await git(checkout, ['branch', '--show-current'])).trim();

// The upstream first, since the default comparison follows it.
function withUpstream(
  branch: string,
  refs: ReadonlyMap<string, RefRecord>,
): string[] {
  if (!branch) return [];
  const local = `${headsPrefix}${branch}`;
  const upstream = refs.get(local)?.upstream;

  return upstream && refs.has(upstream) ? [upstream, local] : [local];
}

const remoteRef = (branch: string, main: string[]): string =>
  `${remotesPrefix}${remoteOf(main[0]) ?? defaultRemote}/${branch}`;

// A named base branch, the remote's first, as the default comparison resolves it.
const baseRefs = (baseBranch: string | undefined, main: string[]): string[] =>
  baseBranch
    ? [remoteRef(baseBranch, main), `${headsPrefix}${baseBranch}`]
    : [];

// A forked branch, the local one first, as the default comparison resolves it.
const forkRefs = (forkBranch: string | undefined, main: string[]): string[] =>
  forkBranch
    ? [`${headsPrefix}${forkBranch}`, remoteRef(forkBranch, main)]
    : [];

// The upstreams the default branch is resolved from, as that resolver reads them.
const upstreams = (
  refs: ReadonlyMap<string, RefRecord>,
): ReadonlyMap<string, string> =>
  new Map(
    [...refs].map(([ref, record]): [string, string] => [
      ref,
      record.upstream ?? '',
    ]),
  );

const asRef = (branch: string): string =>
  branch.startsWith('refs/') ? branch : `${headsPrefix}${branch}`;

// The repository's default branch, resolved by the default comparison's own rule, and the main Checkout's own branch.
async function mainRefs(
  selection: BranchesSelection,
  refs: ReadonlyMap<string, RefRecord>,
): Promise<string[]> {
  const [defaultBranch, project] = await Promise.all([
    defaultBranchRef(selection.projectCheckout, upstreams(refs)),
    currentBranch(selection.projectCheckout),
  ]);

  return [
    ...(defaultBranch ? [asRef(defaultBranch)] : []),
    ...withUpstream(project, refs),
  ];
}

// The default branch, the main Checkout's branch, the branches the default comparison may follow and the Session's branch, each that exists, once.
async function pinnedRefs(
  selection: BranchesSelection,
  refs: ReadonlyMap<string, RefRecord>,
): Promise<string[]> {
  const [main, session] = await Promise.all([
    mainRefs(selection, refs),
    currentBranch(selection.checkout),
  ]);

  const pinned = [
    ...main,
    ...baseRefs(selection.baseBranch, main),
    ...forkRefs(selection.forkBranch, main),
    ...withUpstream(session, refs),
  ];

  return [...new Set(pinned)].filter((ref) => refs.has(ref));
}

// A local branch whose upstream is set but no longer exists: its remote branch was deleted and pruned.
const upstreamGone = (
  record: RefRecord,
  refs: ReadonlyMap<string, RefRecord>,
): boolean => record.upstream !== undefined && !refs.has(record.upstream);

// Branches other than the pinned ones, which still exist: no symbolic ref, none whose upstream is gone, and a remote-tracking ref only when no local branch follows it, so a branch is offered once, by its local name.
function unpinnedLiveRefs(
  refs: ReadonlyMap<string, RefRecord>,
  pinned: ReadonlySet<string>,
): RefRecord[] {
  const followed = new Set([...refs.values()].map((record) => record.upstream));

  return [...refs.values()].filter(
    (record) =>
      !pinned.has(record.ref) &&
      !record.symbolic &&
      !upstreamGone(record, refs) &&
      !followed.has(record.ref),
  );
}

const newestFirst = (left: RefRecord, right: RefRecord): number =>
  right.date - left.date || left.ref.localeCompare(right.ref);

const branchOf = (ref: string): ComparisonBranch => ({
  ref,
  name: refName(ref),
});

/*
 * The branches a Checkout can be compared against. A repository keeps every branch it has ever fetched, so the list
 * keeps the ones that matter and still exist, and never fetches or prunes: a remote branch deleted but not yet pruned
 * is still a ref here, and drops off as newer branches arrive.
 */
export async function listComparisonBranches(
  selection: BranchesSelection,
): Promise<ComparisonBranch[]> {
  const refs = await readRefs(selection.checkout);
  const pinned = await pinnedRefs(selection, refs);

  const recent = unpinnedLiveRefs(refs, new Set(pinned))
    .sort(newestFirst)
    .slice(0, recentComparisonBranchLimit)
    .map((record) => record.ref);

  return [...pinned, ...recent].map(branchOf);
}
