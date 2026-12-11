import type { FixtureAnswer, FixtureRequest } from '@argo/plugin-kit/testing';
import { settingsOf } from './github-fixture-automation';
import type { Held } from './github-fixture-rest';
import type { FixtureComment, FixturePull } from './github-fixture-types';
import type { Json } from './json';

/*
 * GitHub's GraphQL answers to the reads the Plugin makes in place of REST while REST's limit is spent: the signed-in
 * login, a repository, the pull requests of one branch, and a pull request's review comments, from what the REST
 * fixture holds. Nothing for any other query, which the auto-merge fixture answers.
 */

type Variables = {
  owner?: string;
  name?: string;
  number?: number;
  head?: string;
  first?: number;
};

type Body = { query: string; variables: Variables };

const data = (json: Json): FixtureAnswer => ({ json: { data: json } });

const known = ({ pulls, parents }: Held, repository: string): boolean =>
  [...pulls.values()].some(({ base }) => base.repo.full_name === repository) ||
  parents.has(repository) ||
  [...parents.values()].includes(repository);

function repositoryAnswer(held: Held, repository: string): FixtureAnswer {
  if (!known(held, repository)) return data({ repository: null });

  const settings = settingsOf(held, repository);
  const parent = held.parents.get(repository);

  return data({
    repository: {
      nameWithOwner: repository,
      defaultBranchRef: {
        name: held.defaultBranches.get(repository) ?? 'main',
      },
      parent: parent ? { nameWithOwner: parent } : null,
      autoMergeAllowed: settings.allow_auto_merge,
      squashMergeAllowed: settings.allow_squash_merge,
      mergeCommitAllowed: settings.allow_merge_commit,
      rebaseMergeAllowed: settings.allow_rebase_merge,
    },
  });
}

const stateOf = (pull: FixturePull): string =>
  pull.merged ? 'MERGED' : pull.state.toUpperCase();

// The states the query names, such as `states: [OPEN, CLOSED, MERGED]`.
const statesIn = (query: string): string[] =>
  /states: \[([^\]]*)\]/.exec(query)?.[1]?.split(', ') ?? [];

// GitHub filters by the head branch's name alone, whichever fork it is in.
function headListAnswer(
  { pulls }: Held,
  repository: string,
  { query, variables }: Body,
): FixtureAnswer {
  const states = statesIn(query);

  const nodes = pulls
    .values()
    .filter(
      (pull) =>
        pull.base.repo.full_name === repository &&
        pull.head.ref === variables.head &&
        states.includes(stateOf(pull)),
    )
    .map((pull) => ({
      number: pull.number,
      headRepository: { nameWithOwner: pull.head.repo.full_name },
      baseRepository: { nameWithOwner: pull.base.repo.full_name },
    }))
    .toArray();

  return data({
    repository: {
      pullRequests: { pageInfo: { hasNextPage: false }, nodes },
    },
  });
}

type CommentNode = {
  databaseId: number;
  path: string;
  line: number | null;
  body: string;
  authorAssociation: string;
  author: { __typename: string };
};

const commentNode = (comment: FixtureComment): CommentNode => ({
  databaseId: comment.id,
  path: comment.path,
  line: comment.line,
  body: comment.body,
  authorAssociation: comment.author_association,
  author: { __typename: comment.user.type === 'Bot' ? 'Bot' : 'User' },
});

// Each review comment in a thread of its own.
function commentsAnswer({ comments }: Held, key: string): FixtureAnswer {
  const threads = (comments.get(key) ?? []).map((comment) => ({
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [commentNode(comment)],
    },
  }));

  return data({
    repository: {
      pullRequest: {
        reviewThreads: { pageInfo: { hasNextPage: false }, nodes: threads },
      },
    },
  });
}

export function graphqlReadAnswer(
  held: Held,
  request: FixtureRequest,
): FixtureAnswer | undefined {
  const body: Body = JSON.parse(request.body);
  const { owner, name, number } = body.variables;
  const repository = `${String(owner)}/${String(name)}`;

  if (held.graphqlFailWith.status) return undefined;

  if (body.query.includes('viewer { login }'))
    return data({ viewer: { login: 'octocat' } });

  if (body.query.includes('reviewThreads'))
    return commentsAnswer(held, `${repository}#${String(number)}`);

  if (body.query.includes('pullRequests('))
    return headListAnswer(held, repository, body);

  if (body.query.includes('defaultBranchRef'))
    return repositoryAnswer(held, repository);

  return undefined;
}
