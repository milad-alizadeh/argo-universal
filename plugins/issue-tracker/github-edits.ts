import type { Argo } from '@argo/plugin-kit';
import {
  accepted,
  answerOf,
  issueUrl,
  repositoryUrl,
  restRequest,
  RestLimitSpent,
  type GitHubRequest,
} from './github-api';
import {
  assigneeOverGraphql,
  createLabelOverGraphql,
  labelOverGraphql,
  listOverGraphql,
  statusOverGraphql,
} from './github-edits-graphql';
import { labelColor, type IssueLabel, type IssueStatus } from './github-issues';
import { isObject, nonEmpty, pick, type Json } from './json';

type Fetch = Argo['fetch'];

type Target = { repository: string; projectId: string };

// What a person can put on an Issue: the repository's labels, in GitHub's colours, and the people it can be assigned to.
export type Choices = { labels: IssueLabel[]; assignees: string[] };

// GitHub's largest page.
const perPage = 100;

// GitHub's answer is what the code reads; anything else is refused, not skipped.
function entriesOf(answer: Json): Json[] {
  if (!Array.isArray(answer))
    throw new Error('GitHub returned an invalid list.');

  return answer;
}

function labelOf(entry: Json): IssueLabel {
  const name = nonEmpty(pick(entry, 'name'));
  const color = pick(entry, 'color');

  if (name === null) throw new Error('GitHub returned an invalid label.');

  return labelColor(name, typeof color === 'string' ? color : undefined);
}

function loginOf(entry: Json): string {
  const login = isObject(entry) ? nonEmpty(entry.login) : null;

  if (login === null) throw new Error('GitHub returned an invalid person.');

  return login;
}

// A person scrolls and searches a few hundred before they stop; past this many pages the rest is left out.
const maxPages = 10;

// One page of a list.
const pageOf = async (
  fetch: Fetch,
  projectId: string,
  { url, page }: { url: string; page: number },
): Promise<Json[]> => {
  const request = restRequest('GET', `${url}?per_page=${perPage}&page=${page}`);

  return entriesOf(await answerOf(fetch, projectId, request));
};

// Every page of a list GitHub has, up to the limit.
async function listOf(
  fetch: Fetch,
  projectId: string,
  url: string,
): Promise<Json[]> {
  const found: Json[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const entries = await pageOf(fetch, projectId, { url, page });

    found.push(...entries);

    if (entries.length < perPage) break;
  }

  return found;
}

export async function readChoices(
  fetch: Fetch,
  { repository, projectId }: Target,
): Promise<Choices> {
  const read = (list: 'labels' | 'assignees'): Promise<Json[]> =>
    overGraphqlWhenSpent(
      () => listOf(fetch, projectId, `${repositoryUrl(repository)}/${list}`),
      () =>
        listOverGraphql(
          fetch,
          { repository, projectId },
          list === 'labels' ? 'labels' : 'assignableUsers',
        ),
    );

  const [labels, assignees] = await Promise.all([
    read('labels'),
    read('assignees'),
  ]);

  return { labels: labels.map(labelOf), assignees: assignees.map(loginOf) };
}

export type IssueEdit =
  | { kind: 'label'; name: string; on: boolean }
  | { kind: 'assignee'; login: string; on: boolean }
  | { kind: 'new-label'; name: string }
  | { kind: 'status'; status: IssueStatus };

// What GitHub's REST API takes for each status, with the reason it records.
const states = {
  open: { state: 'open', state_reason: 'reopened' },
  closed: { state: 'closed', state_reason: 'completed' },
} as const;

type Located = Target & { number: number };

// One call of an edit: the REST call, and the same call through GraphQL for while REST's limit is spent.
type Step = { rest: GitHubRequest; graphql: () => Promise<void> };

// The REST call, or the same through GraphQL when GitHub refused it for REST's spent limit alone.
async function overGraphqlWhenSpent<T>(
  rest: () => Promise<T>,
  graphql: () => Promise<T>,
): Promise<T> {
  try {
    return await rest();
  } catch (error) {
    if (error instanceof RestLimitSpent) return graphql();
    throw error;
  }
}

const labelStep = (
  fetch: Fetch,
  target: Located,
  { name, on }: { name: string; on: boolean },
): Step => {
  const url = issueUrl(target.repository, target.number);

  return {
    rest: on
      ? restRequest('POST', `${url}/labels`, { labels: [name] })
      : restRequest('DELETE', `${url}/labels/${encodeURIComponent(name)}`),
    graphql: () => labelOverGraphql(fetch, target, { name, on }),
  };
};

const assigneeStep = (
  fetch: Fetch,
  target: Located,
  { login, on }: { login: string; on: boolean },
): Step => ({
  rest: restRequest(
    on ? 'POST' : 'DELETE',
    `${issueUrl(target.repository, target.number)}/assignees`,
    { assignees: [login] },
  ),
  graphql: () => assigneeOverGraphql(fetch, target, { login, on }),
});

// A label that is not there yet is made first, then put on the Issue.
const newLabelSteps = (fetch: Fetch, target: Located, name: string): Step[] => [
  {
    rest: restRequest('POST', `${repositoryUrl(target.repository)}/labels`, {
      name,
    }),
    graphql: () => createLabelOverGraphql(fetch, target, name),
  },
  labelStep(fetch, target, { name, on: true }),
];

const statusStep = (
  fetch: Fetch,
  target: Located,
  status: IssueStatus,
): Step => ({
  rest: restRequest(
    'PATCH',
    issueUrl(target.repository, target.number),
    states[status],
  ),
  graphql: () => statusOverGraphql(fetch, target, status === 'open'),
});

// Each edit as the calls GitHub takes for it.
const stepsOf = (fetch: Fetch, target: Located, edit: IssueEdit): Step[] => {
  if (edit.kind === 'status') return [statusStep(fetch, target, edit.status)];

  if (edit.kind === 'new-label') return newLabelSteps(fetch, target, edit.name);

  return [
    edit.kind === 'assignee'
      ? assigneeStep(fetch, target, edit)
      : labelStep(fetch, target, edit),
  ];
};

/*
 * Puts a label or a person on an Issue, takes them off, or closes or reopens it, as the signed-in person. The calls run in order, and the
 * first one GitHub refuses ends the edit with GitHub's own reason; Argo marks the Plugin's pages stale when the
 * Operation that calls this ends. A call refused for REST's spent limit alone is made through GraphQL instead.
 */
export async function editIssue(
  fetch: Fetch,
  target: Located,
  edit: IssueEdit,
): Promise<void> {
  // A status change never read GitHub's answer, and still does not.
  const answer = edit.kind === 'status' ? accepted : answerOf;

  for (const { rest, graphql } of stepsOf(fetch, target, edit))
    await overGraphqlWhenSpent(async () => {
      await answer(fetch, target.projectId, rest);
    }, graphql);
}
