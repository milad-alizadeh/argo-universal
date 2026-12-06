import type { GraphqlRead } from './graphql-reads';
import { isObject, valueAt, type Json } from './json';
import { queryParam } from './query-params';

/*
 * The repository-wide REST reads GitHub also answers through GraphQL: the signed-in login, a repository with its
 * default branch, fork parent and merge settings, and the pull requests whose head is one branch. Each answer is turned
 * back into the REST answer's shape, as far as the Plugin reads it.
 */

const repositoryPath = /^repos\/([^/]+)\/([^/?]+)$/;

const headListPath = /^repos\/([^/]+)\/([^/]+)\/pulls\?(.*)$/;

// The most pull requests one REST page lists, and so the most one GraphQL read stands in for.
const pageLimit = 100;

// What REST lists to a page when the request does not say.
const defaultPerPage = 30;

const viewerQuery = 'query { viewer { login } }';

const repositoryQuery = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    nameWithOwner
    defaultBranchRef { name }
    parent { nameWithOwner }
    autoMergeAllowed squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed
  }
}`;

// The states come from `statesOf` alone, never from the request, so they are written into the query.
const headListQuery = (
  states: readonly string[],
): string => `query($owner: String!, $name: String!, $head: String!, $first: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequests(headRefName: $head, states: [${states.join(', ')}], first: $first) {
      pageInfo { hasNextPage }
      nodes { number headRepository { nameWithOwner } baseRepository { nameWithOwner } }
    }
  }
}`;

const named = (value: Json | undefined): Json =>
  typeof value === 'string' ? { full_name: value } : null;

const nodesOf = (value: Json | undefined): Json[] => {
  const nodes = isObject(value) ? value.nodes : undefined;

  return Array.isArray(nodes) ? nodes : [];
};

const found = (value: Json | undefined): Json | undefined =>
  value === null ? undefined : value;

const viewerRead: GraphqlRead = {
  query: viewerQuery,
  variables: {},
  restOf: (data) => {
    const login = valueAt(data, ['viewer', 'login']);

    return typeof login === 'string' ? { login } : undefined;
  },
};

// A repository as REST describes it, from GraphQL's names for the same facts.
const restRepository = (repository: Json): Json => ({
  full_name: valueAt(repository, ['nameWithOwner']) ?? null,
  default_branch: valueAt(repository, ['defaultBranchRef', 'name']) ?? null,
  parent: named(valueAt(repository, ['parent', 'nameWithOwner'])),
  allow_auto_merge: valueAt(repository, ['autoMergeAllowed']) === true,
  allow_squash_merge: valueAt(repository, ['squashMergeAllowed']) === true,
  allow_merge_commit: valueAt(repository, ['mergeCommitAllowed']) === true,
  allow_rebase_merge: valueAt(repository, ['rebaseMergeAllowed']) === true,
});

function repositoryRead(endpoint: string): GraphqlRead | undefined {
  const match = repositoryPath.exec(endpoint);

  if (!match) return undefined;

  return {
    query: repositoryQuery,
    variables: { owner: String(match[1]), name: String(match[2]) },
    restOf: (data) => {
      const repository = found(valueAt(data, ['repository']));

      return repository && restRepository(repository);
    },
  };
}

const statesOf = new Map<string, readonly string[]>([
  ['open', ['OPEN']],
  ['closed', ['CLOSED', 'MERGED']],
  ['all', ['OPEN', 'CLOSED', 'MERGED']],
]);

const restListed = (pull: Json): Json => ({
  number: valueAt(pull, ['number']) ?? null,
  head: { repo: named(valueAt(pull, ['headRepository', 'nameWithOwner'])) },
  base: { repo: named(valueAt(pull, ['baseRepository', 'nameWithOwner'])) },
});

/*
 * The first page of a repository's pull requests from `owner:branch`. GraphQL filters by the branch's name alone, as the
 * REST list's readers already allow for, so another fork's same-named branch is told apart from the repositories named.
 * A later page, or a list longer than one read, is left to REST.
 */
function headListRead(endpoint: string): GraphqlRead | undefined {
  const match = headListPath.exec(endpoint);

  if (!match) return undefined;

  const query = String(match[3]);
  const head = queryParam(query, 'head')?.split(':').slice(1).join(':');
  const states = statesOf.get(queryParam(query, 'state') ?? 'open');
  const first = Number(queryParam(query, 'per_page') ?? defaultPerPage);

  if (!head || !states || (queryParam(query, 'page') ?? '1') !== '1')
    return undefined;

  if (!Number.isSafeInteger(first) || first < 1 || first > pageLimit)
    return undefined;

  return {
    query: headListQuery(states),
    variables: { owner: String(match[1]), name: String(match[2]), head, first },
    restOf: (data) => {
      const pulls = found(valueAt(data, ['repository', 'pullRequests']));

      const whole =
        pulls !== undefined &&
        valueAt(pulls, ['pageInfo', 'hasNextPage']) === false;

      return whole ? nodesOf(pulls).map(restListed) : undefined;
    },
  };
}

// The GraphQL query that reads what this repository-wide REST endpoint does, or nothing when it is not one.
export function repositoryReadOf(endpoint: string): GraphqlRead | undefined {
  if (endpoint === 'user') return viewerRead;

  return repositoryRead(endpoint) ?? headListRead(endpoint);
}
