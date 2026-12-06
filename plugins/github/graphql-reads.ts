import { commentsReadOf } from './graphql-comments-read';
import { repositoryReadOf } from './graphql-repository-reads';
import { isObject, valueAt, type Json } from './json';
import { checksPageSize } from './pull-checks';

/*
 * The REST reads GitHub also answers through GraphQL, each as one query: a pull request, the Checks of one commit, its
 * review comments, a repository, the pull requests of one branch, and the signed-in login. A pull request's files stay
 * REST's alone, as GraphQL gives no patch.
 * GraphQL has its own rate limit, so while REST's `core` limit is spent these reads still reach GitHub. Each answer is
 * turned back into the REST answer's shape, so the reads that parse it are the same either way.
 */
export type GraphqlRead = {
  query: string;
  variables: Record<string, string | number>;
  // The REST answer's JSON out of GraphQL's `data`, or nothing when GitHub did not find what was asked.
  restOf: (data: Json) => Json | undefined;
};

const pullPath = /^repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)$/;

const checksPath =
  /^repos\/([^/]+)\/([^/]+)\/commits\/([0-9a-f]{40})\/check-runs(?:\?.*)?$/;

const pullQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id number title url state merged mergedAt isDraft mergeStateStatus
      headRefName headRefOid baseRefName
      headRepository { nameWithOwner }
      baseRepository { nameWithOwner }
      author { login }
      changedFiles additions deletions
      autoMergeRequest { mergeMethod }
    }
  }
}`;

// Every Check run of a commit, across its check suites, as far as the REST read pages them.
const checksQuery = `query($owner: String!, $name: String!, $oid: GitObjectID!) {
  repository(owner: $owner, name: $name) {
    object(oid: $oid) {
      ... on Commit {
        checkSuites(first: ${checksPageSize}) {
          nodes {
            checkRuns(first: ${checksPageSize}) {
              totalCount
              nodes { databaseId name status conclusion }
            }
          }
        }
      }
    }
  }
}`;

const lower = (value: Json | undefined): Json =>
  typeof value === 'string' ? value.toLowerCase() : null;

const named = (value: Json | undefined): Json =>
  typeof value === 'string' ? { full_name: value } : null;

// A pull request as REST describes it, from GraphQL's names for the same facts.
function restPull(pull: Json): Json {
  const state = valueAt(pull, ['state']);

  return {
    node_id: valueAt(pull, ['id']) ?? null,
    number: valueAt(pull, ['number']) ?? null,
    title: valueAt(pull, ['title']) ?? null,
    html_url: valueAt(pull, ['url']) ?? null,
    state: state === 'OPEN' ? 'open' : 'closed',
    merged: valueAt(pull, ['merged']) === true,
    merged_at: valueAt(pull, ['mergedAt']) ?? null,
    draft: valueAt(pull, ['isDraft']) === true,
    mergeable_state: lower(valueAt(pull, ['mergeStateStatus'])),
    head: {
      ref: valueAt(pull, ['headRefName']) ?? null,
      sha: valueAt(pull, ['headRefOid']) ?? null,
      repo: named(valueAt(pull, ['headRepository', 'nameWithOwner'])),
    },
    base: {
      ref: valueAt(pull, ['baseRefName']) ?? null,
      repo: named(valueAt(pull, ['baseRepository', 'nameWithOwner'])),
    },
    user: { login: valueAt(pull, ['author', 'login']) ?? null },
    changed_files: valueAt(pull, ['changedFiles']) ?? null,
    additions: valueAt(pull, ['additions']) ?? null,
    deletions: valueAt(pull, ['deletions']) ?? null,
    auto_merge: valueAt(pull, ['autoMergeRequest']) ?? null,
  };
}

const nodesOf = (value: Json | undefined): Json[] => {
  const nodes = isObject(value) ? value.nodes : undefined;

  return Array.isArray(nodes) ? nodes : [];
};

const restRun = (run: Json): Json => ({
  id: valueAt(run, ['databaseId']) ?? null,
  name: valueAt(run, ['name']) ?? null,
  status: lower(valueAt(run, ['status'])),
  conclusion: lower(valueAt(run, ['conclusion'])),
});

// A commit's Check runs as REST lists them, with GitHub's own count so a list cut short is still refused.
function restChecks(commit: Json): Json {
  const runs = nodesOf(valueAt(commit, ['checkSuites'])).map((suite) =>
    valueAt(suite, ['checkRuns']),
  );

  const total = runs.reduce<number>((sum, list) => {
    const count = valueAt(list ?? null, ['totalCount']);

    return sum + (typeof count === 'number' ? count : 0);
  }, 0);

  return {
    total_count: total,
    check_runs: runs.flatMap((list) => nodesOf(list).map(restRun)),
  };
}

const found = (value: Json | undefined): Json | undefined =>
  value === null ? undefined : value;

// The GraphQL query that reads what this REST endpoint does, or nothing when only REST has it.
export function graphqlReadOf(endpoint: string): GraphqlRead | undefined {
  const pull = pullPath.exec(endpoint);

  if (pull)
    return {
      query: pullQuery,
      variables: {
        owner: String(pull[1]),
        name: String(pull[2]),
        number: Number(pull[3]),
      },
      restOf: (data) => {
        const node = found(valueAt(data, ['repository', 'pullRequest']));

        return node && restPull(node);
      },
    };

  const checks = checksPath.exec(endpoint);

  if (checks)
    return {
      query: checksQuery,
      variables: {
        owner: String(checks[1]),
        name: String(checks[2]),
        oid: String(checks[3]),
      },
      restOf: (data) => {
        const commit = found(valueAt(data, ['repository', 'object']));

        return commit && restChecks(commit);
      },
    };

  return commentsReadOf(endpoint) ?? repositoryReadOf(endpoint);
}
