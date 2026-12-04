import type { AutomationOffer } from './pull-automation';
import type { CheckInfo } from './pull-checks';
import type { PullInfo } from './pull-info';
import { changeId } from './pull-reference';

// One Change as Argo's Changes Slot takes it (ADR-0052); the Slot's schema checks it again at the boundary.
export type ChangeItem = {
  id: string;
  stage: PullInfo['stage'];
  title: string;
  provider: 'github';
  repository: string;
  branch: string;
  headRepository?: string;
  base: string;
  head: string;
  pullRequest: { number: number; url: string };
  draft?: true;
  conflict?: true;
  // Set when this pull request is the line of work the Session's Checkout is on (see `pull-checkout.ts`).
  onCheckout?: true;
  totals: { files: number; additions: number; deletions: number };
  // Absent while the Checks are not known, which is never the same as passed.
  checks?: Pick<CheckInfo, 'name' | 'state'>[];
  // Set when the latest read failed and the rest is what was last known.
  stale?: 'signIn' | 'access' | 'rateLimited' | 'failed';
  // What the Plugin offers to turn on; absent where it was not read, as when a pull request has only just been attached.
  automation?: AutomationOffer;
};

// What a pull request's Change carries beside what GitHub said of the pull request itself.
export type Refresh = Pick<ChangeItem, 'checks' | 'stale' | 'automation'>;

const totalsOf = ({
  files,
  additions,
  deletions,
}: PullInfo): ChangeItem['totals'] => ({ files, additions, deletions });

// Draft and conflict can both hold, so each is its own fact.
const modifiersOf = ({
  draft,
  conflict,
}: PullInfo): Pick<ChangeItem, 'draft' | 'conflict'> => ({
  ...(draft && { draft: true as const }),
  ...(conflict && { conflict: true as const }),
});

// Where the pull request is and what it is called; its identity is its repository plus number (ADR-0052).
const factsOf = (
  pull: PullInfo,
): Omit<ChangeItem, 'totals' | keyof Refresh> => ({
  id: changeId(pull),
  stage: pull.stage,
  title: pull.title,
  provider: 'github',
  repository: pull.repository,
  branch: pull.branch,
  ...(pull.headRepository && { headRepository: pull.headRepository }),
  base: pull.base,
  head: pull.head,
  pullRequest: { number: pull.number, url: pull.url },
  ...modifiersOf(pull),
});

// A field of the Refresh only when it was read, so an absent one stays absent.
const present = <Key extends keyof Refresh>(
  key: Key,
  value: Refresh[Key],
): Refresh => (value === undefined ? {} : { [key]: value });

const refreshFields = ({ checks, stale, automation }: Refresh): Refresh => ({
  ...present('checks', checks),
  ...present('stale', stale),
  ...present('automation', automation),
});

export const changeOf = (
  pull: PullInfo,
  refresh: Refresh = {},
): ChangeItem => ({
  ...factsOf(pull),
  totals: totalsOf(pull),
  ...refreshFields(refresh),
});
