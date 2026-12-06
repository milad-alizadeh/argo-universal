import type { FixtureAnswer, FixtureRequest } from '@argo/plugin-kit/testing';
import type { FixtureCheck, FixturePull } from './github-fixture-types';

// What GitHub says of a repository's merge settings; a repository nobody set is open to every method.
export type FixtureRepository = {
  allow_auto_merge: boolean;
  allow_squash_merge: boolean;
  allow_merge_commit: boolean;
  allow_rebase_merge: boolean;
};

export const openRepository: FixtureRepository = {
  allow_auto_merge: true,
  allow_squash_merge: true,
  allow_merge_commit: true,
  allow_rebase_merge: true,
};

export type Automated = {
  pulls: Map<string, FixturePull>;
  // The Check runs of a commit, by `owner/repository@sha`, which GraphQL lists by check suite.
  checks: Map<string, FixtureCheck[]>;
  repositories: Map<string, FixtureRepository>;
  // Set to make GraphQL calls fail with this status.
  graphqlFailWith: { status: number | null };
};

// One auto-merge call GitHub received: turned on with a method, merged now with a method, or turned off.
export type AutoMergeCall = {
  kind: 'enable' | 'merge' | 'disable';
  pullRequestId: string;
  mergeMethod?: string;
};

export const graphqlPath = '/graphql';

// What the Plugin sends GitHub's GraphQL endpoint: the read and the two mutations each fill their own variables.
type Variables = {
  pullRequestId?: string;
  mergeMethod?: string;
  owner?: string;
  name?: string;
  number?: number;
  oid?: string;
};

type Body = { query: string; variables: Variables };

const bodyOf = ({ body }: Pick<FixtureRequest, 'body'>): Body =>
  JSON.parse(body);

const byId = (
  pulls: Map<string, FixturePull>,
  id: string | undefined,
): FixturePull[] => [...pulls.values()].filter((pull) => pull.node_id === id);

// The merge states GitHub could merge now, so it will not queue auto-merge on them.
const mergeableNow = new Set(['clean', 'has_hooks', 'unstable']);

// GitHub's refusal for a pull request it could merge now.
const mergeableNowRefusal = (state: string): FixtureAnswer => ({
  json: {
    errors: [{ message: `Pull request is in ${state} status` }],
  },
});

function merge(pull: FixturePull): undefined {
  pull.state = 'closed';
  pull.merged = true;

  return undefined;
}

function enable(pull: FixturePull, method: string): FixtureAnswer | undefined {
  if (mergeableNow.has(pull.mergeable_state))
    return mergeableNowRefusal(pull.mergeable_state);

  pull.auto_merge = { merge_method: method };

  return undefined;
}

function disable(pull: FixturePull): undefined {
  pull.auto_merge = null;

  return undefined;
}

// Each mutation changes the pull request, or answers GitHub's refusal.
const apply = (
  pull: FixturePull,
  { query, variables }: Body,
): FixtureAnswer | undefined => {
  if (query.includes('mergePullRequest')) return merge(pull);

  return query.includes('enablePullRequestAutoMerge')
    ? enable(pull, String(variables.mergeMethod))
    : disable(pull);
};

function mutate(held: Automated, body: Body): FixtureAnswer {
  const [pull] = byId(held.pulls, body.variables.pullRequestId);

  if (!pull)
    return { json: { errors: [{ message: 'Could not resolve to a node' }] } };

  return (
    apply(pull, body) ?? {
      json: { data: { pullRequest: { id: pull.node_id } } },
    }
  );
}

const keyOf = ({ owner, name, number }: Variables): string =>
  `${String(owner)}/${String(name)}#${String(number)}`;

// A pull request as GraphQL names its facts.
type PullAnswer = {
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  merged: boolean;
  mergedAt: string | null;
  isDraft: boolean;
  mergeStateStatus: string;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  headRepository: { nameWithOwner: string };
  baseRepository: { nameWithOwner: string };
  author: { login: string };
  changedFiles: number;
  additions: number | string;
  deletions: number;
  autoMergeRequest: { mergeMethod: string } | null;
};

const pullAnswer = (pull: FixturePull): PullAnswer => ({
  id: pull.node_id,
  number: pull.number,
  title: pull.title,
  url: pull.html_url,
  state: pull.merged ? 'MERGED' : pull.state.toUpperCase(),
  merged: pull.merged,
  mergedAt: pull.merged_at ?? null,
  isDraft: pull.draft,
  mergeStateStatus: pull.mergeable_state.toUpperCase(),
  headRefName: pull.head.ref,
  headRefOid: pull.head.sha,
  baseRefName: pull.base.ref,
  headRepository: { nameWithOwner: pull.head.repo.full_name },
  baseRepository: { nameWithOwner: pull.base.repo.full_name },
  author: { login: pull.user.login },
  changedFiles: pull.changed_files,
  additions: pull.additions,
  deletions: pull.deletions,
  autoMergeRequest: pull.auto_merge
    ? { mergeMethod: pull.auto_merge.merge_method.toUpperCase() }
    : null,
});

// A Check run as GraphQL names it.
type RunAnswer = {
  databaseId: number;
  name: string;
  status: string;
  conclusion: string | null;
};

type CommitAnswer = {
  checkSuites: {
    nodes: { checkRuns: { totalCount: number; nodes: RunAnswer[] } }[];
  };
};

const runAnswer = (check: FixtureCheck, index: number): RunAnswer => ({
  databaseId: check.id ?? index + 1,
  name: check.name,
  status: check.status.toUpperCase(),
  conclusion: check.conclusion?.toUpperCase() ?? null,
});

// A commit's Check runs, all in one check suite.
const commitAnswer = (runs: readonly FixtureCheck[]): CommitAnswer => ({
  checkSuites: {
    nodes: [
      { checkRuns: { totalCount: runs.length, nodes: runs.map(runAnswer) } },
    ],
  },
});

function read(held: Automated, { variables }: Body): FixtureAnswer {
  if (variables.oid !== undefined) {
    const runs = held.checks.get(
      `${String(variables.owner)}/${String(variables.name)}@${variables.oid}`,
    );

    return {
      json: { data: { repository: { object: commitAnswer(runs ?? []) } } },
    };
  }

  const pull = held.pulls.get(keyOf(variables));

  return {
    json: {
      data: {
        repository: {
          pullRequest: pull ? pullAnswer(pull) : null,
        },
      },
    },
  };
}

// GitHub's GraphQL endpoint, for the two auto-merge mutations and the one read of a pull request's auto-merge.
export function graphqlAnswer(
  held: Automated,
  request: FixtureRequest,
): FixtureAnswer {
  if (held.graphqlFailWith.status)
    return {
      status: held.graphqlFailWith.status,
      json: { message: 'Server Error' },
    };

  const body = bodyOf(request);

  return body.query.includes('mutation')
    ? mutate(held, body)
    : read(held, body);
}

// A repository's merge settings as the REST repository answer carries them.
export const settingsOf = (
  { repositories }: Automated,
  repository: string,
): FixtureRepository => repositories.get(repository) ?? openRepository;

const kindOf = (query: string): AutoMergeCall['kind'] => {
  if (query.includes('mergePullRequest')) return 'merge';

  return query.includes('enablePullRequestAutoMerge') ? 'enable' : 'disable';
};

const callOf = ({ query, variables }: Body): AutoMergeCall => ({
  kind: kindOf(query),
  pullRequestId: String(variables.pullRequestId),
  ...(variables.mergeMethod !== undefined && {
    mergeMethod: variables.mergeMethod,
  }),
});

function callsOf(request: FixtureRequest): AutoMergeCall[] {
  if (request.path !== graphqlPath) return [];

  const body = bodyOf(request);

  return body.query.includes('mutation') ? [callOf(body)] : [];
}

export const autoMergeCalls = (
  requests: readonly FixtureRequest[],
): AutoMergeCall[] => requests.flatMap(callsOf);
