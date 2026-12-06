import type { GraphqlRead } from './graphql-reads';
import { isObject, valueAt, type Json } from './json';
import { queryParam } from './query-params';

// A pull request's review comments page, as the Plugin asks REST for them.
const commentsPath = /^repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)\/comments\?(.*)$/;

// The most threads, and comments in a thread, one GraphQL read takes; a pull request with more is left to REST.
const threadLimit = 100;

const commentsQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: ${threadLimit}) {
        pageInfo { hasNextPage }
        nodes {
          comments(first: ${threadLimit}) {
            pageInfo { hasNextPage }
            nodes { databaseId path line body authorAssociation author { __typename } }
          }
        }
      }
    }
  }
}`;

const nodesOf = (value: Json | undefined): Json[] => {
  const nodes = isObject(value) ? value.nodes : undefined;

  return Array.isArray(nodes) ? nodes : [];
};

const whole = (connection: Json | undefined): boolean =>
  connection !== undefined &&
  valueAt(connection, ['pageInfo', 'hasNextPage']) === false;

// A review comment as REST describes it; GraphQL names a GitHub App's author by its type, `Bot`.
const restComment = (comment: Json): Json => ({
  id: valueAt(comment, ['databaseId']) ?? null,
  path: valueAt(comment, ['path']) ?? null,
  line: valueAt(comment, ['line']) ?? null,
  body: valueAt(comment, ['body']) ?? null,
  author_association: valueAt(comment, ['authorAssociation']) ?? null,
  user: { type: valueAt(comment, ['author', '__typename']) ?? null },
});

const idOf = (comment: Json): number => {
  const id = valueAt(comment, ['id']);

  return typeof id === 'number' ? id : 0;
};

/*
 * Every review comment of a pull request, oldest first as REST lists them, out of its review threads: all on the first
 * page and none after, so the paged read stops after one. Nothing when GitHub has more than one read takes.
 */
function restComments(data: Json, page: string): Json | undefined {
  const threads = valueAt(data, ['repository', 'pullRequest', 'reviewThreads']);

  if (!whole(threads)) return undefined;

  const lists = nodesOf(threads).map((thread) => valueAt(thread, ['comments']));

  if (!lists.every(whole)) return undefined;

  if (page !== '1') return [];

  return lists
    .flatMap((list) => nodesOf(list).map(restComment))
    .toSorted((one, other) => idOf(one) - idOf(other));
}

// The GraphQL read of a pull request's review comments, or nothing when this endpoint is not that list.
export function commentsReadOf(endpoint: string): GraphqlRead | undefined {
  const match = commentsPath.exec(endpoint);

  if (!match) return undefined;

  const page = queryParam(String(match[4]), 'page') ?? '1';

  return {
    query: commentsQuery,
    variables: {
      owner: String(match[1]),
      name: String(match[2]),
      number: Number(match[3]),
    },
    restOf: (data) => restComments(data, page),
  };
}
