import type { Argo } from '@argo/plugin-kit';
import { expect, it } from 'vitest';
import { createGitHubTracker } from './github-tracker';
import type { JsonObject } from './json';
import { reply } from './tracker-answering';

type Fetch = Argo['fetch'];

type Asked = { query: string; variables: JsonObject };

const forbidden = 403;

// GitHub's answer to every REST call once the `core` limit is spent; GraphQL keeps its own limit.
const coreSpent = (): Awaited<ReturnType<Fetch>> => {
  const body = JSON.stringify({
    message: 'API rate limit exceeded for user ID 1.',
  });

  return {
    ok: false,
    status: forbidden,
    statusText: '',
    headers: {
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': '4000000000',
      'x-ratelimit-resource': 'core',
    },
    body,
    truncated: false,
    text: () => Promise.resolve(body),
    json: () => Promise.resolve(JSON.parse(body)),
  };
};

// What GitHub's GraphQL answers each read the edits make; mutations answer an empty object.
const graphqlAnswer = (
  { query }: Asked,
  { labelMissing }: Options,
): JsonObject => {
  if (query.includes('mutation'))
    return { data: { done: { label: { id: 'L_new' } } } };

  if (query.includes('(first: 100'))
    return {
      data: {
        repository: {
          labels: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ name: 'bug', color: 'd73a4a' }],
          },
          assignableUsers: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ login: 'ada' }],
          },
        },
      },
    };

  return {
    data: {
      repository: {
        id: 'R_1',
        issue: { id: 'I_7' },
        label: labelMissing ? null : { id: 'L_bug' },
      },
      user: { id: 'U_ada' },
    },
  };
};

type Options = { labelMissing?: boolean };

type Spent = {
  asked: Asked[];
  tracker: ReturnType<typeof createGitHubTracker>;
};

function restSpentTracker(options: Options = {}): Spent {
  const asked: Asked[] = [];

  const fetch: Fetch = (url, init) => {
    if (!url.endsWith('/graphql')) return Promise.resolve(coreSpent());

    const body: Asked = JSON.parse(String(init?.body));

    asked.push(body);

    return Promise.resolve(reply(200, graphqlAnswer(body, options)));
  };

  const tracker = createGitHubTracker(fetch, {
    projectId: 'project-1',
    repository: 'owner/repository',
  });

  return { asked, tracker };
}

const mutationsOf = (asked: Asked[]): string[] =>
  asked.flatMap(({ query }) => {
    const name = /mutation[^{]*\{\s*done:\s*(\w+)/.exec(query)?.[1];

    return name === undefined ? [] : [name];
  });

it('reads the labels and assignable people through GraphQL while the REST limit is spent', async () => {
  const { tracker } = restSpentTracker();

  expect(await tracker.choices()).toEqual({
    labels: [{ name: 'bug', color: '#d73a4a' }],
    assignees: ['ada'],
  });
});

it.each([
  [{ kind: 'label', name: 'bug', on: true }, ['addLabelsToLabelable']],
  [{ kind: 'label', name: 'bug', on: false }, ['removeLabelsFromLabelable']],
  [{ kind: 'assignee', login: 'ada', on: true }, ['addAssigneesToAssignable']],
  [
    { kind: 'assignee', login: 'ada', on: false },
    ['removeAssigneesFromAssignable'],
  ],
  [{ kind: 'new-label', name: 'bug' }, ['createLabel', 'addLabelsToLabelable']],
  [{ kind: 'status', status: 'closed' }, ['closeIssue']],
  [{ kind: 'status', status: 'open' }, ['reopenIssue']],
] as const)(
  'makes the edit %j through GraphQL while the REST limit is spent',
  async (edit, expected) => {
    const { asked, tracker } = restSpentTracker();

    await tracker.edit(7, edit);

    expect(mutationsOf(asked)).toEqual(expected);
  },
);

it('makes a label the repository lacks before putting it on, as REST does, while the REST limit is spent', async () => {
  const { asked, tracker } = restSpentTracker({ labelMissing: true });

  await tracker.edit(7, { kind: 'label', name: 'new', on: true });

  expect(mutationsOf(asked)).toEqual(['createLabel', 'addLabelsToLabelable']);
});

it('closes an Issue as completed through GraphQL, as the REST edit does', async () => {
  const { asked, tracker } = restSpentTracker();

  await tracker.edit(7, { kind: 'status', status: 'closed' });

  expect(asked.at(-1)).toMatchObject({
    query: expect.stringContaining('stateReason: COMPLETED'),
    variables: { subject: 'I_7' },
  });
});
