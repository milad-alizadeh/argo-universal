import type { Argo } from '@argo/plugin-kit';
import { graphqlData, graphqlRequest } from './github-api';
import { split } from './github-documents';
import { at, nonEmpty, pick, type Json } from './json';

/*
 * The Issue edits and the choices read through GraphQL, for while GitHub's REST `core` limit is spent: GraphQL keeps a
 * limit of its own. Each names its objects by node id, so the ids are looked up first, in one read.
 */

type Fetch = Argo['fetch'];

export type Target = { repository: string; projectId: string };

export type Located = Target & { number: number };

// GitHub's largest page, and as many pages as the REST read takes.
const perPage = 100;

const maxPages = 10;

// The colour GitHub gives a label made without one.
const defaultLabelColor = 'ededed';

type Ids = { repository: string; issue: string; label: string; user: string };

type Wanted = { label?: string; login?: string };

// The ids an edit needs, and only those: a label or a person is asked for only when the edit names one.
const idsQuery = ({ label, login }: Wanted): string => {
  const variables = [
    '$owner: String!, $name: String!, $number: Int!',
    label === undefined ? '' : ', $label: String!',
    login === undefined ? '' : ', $login: String!',
  ].join('');

  return `query(${variables}) {
  repository(owner: $owner, name: $name) {
    id
    issue(number: $number) { id }
    ${label === undefined ? '' : 'label(name: $label) { id }'}
  }
  ${login === undefined ? '' : 'user(login: $login) { id }'}
}`;
};

const idAt = (data: Json, ...path: string[]): string =>
  nonEmpty(at(data, ...path)) ?? '';

const required = (id: string, what: string): string => {
  if (id === '') throw new Error(`GitHub has no ${what}.`);

  return id;
};

async function idsOf(
  fetch: Fetch,
  { repository, projectId, number }: Located,
  wanted: Wanted,
): Promise<Ids> {
  const [owner, name] = split(repository);

  const data = await graphqlData(
    fetch,
    projectId,
    graphqlRequest(idsQuery(wanted), {
      owner,
      name,
      number,
      ...(wanted.label !== undefined && { label: wanted.label }),
      ...(wanted.login !== undefined && { login: wanted.login }),
    }),
  );

  return {
    repository: idAt(data, 'repository', 'id'),
    issue: idAt(data, 'repository', 'issue', 'id'),
    label: idAt(data, 'repository', 'label', 'id'),
    user: idAt(data, 'user', 'id'),
  };
}

// One mutation, its field aliased `done` so every edit reads the same.
const mutation = (variables: string, field: string, input: string): string =>
  `mutation(${variables}) { done: ${field}(input: { ${input} }) { clientMutationId } }`;

const labelMutation = (on: boolean): string =>
  mutation(
    '$subject: ID!, $label: ID!',
    on ? 'addLabelsToLabelable' : 'removeLabelsFromLabelable',
    'labelableId: $subject, labelIds: [$label]',
  );

const assigneeMutation = (on: boolean): string =>
  mutation(
    '$subject: ID!, $user: ID!',
    on ? 'addAssigneesToAssignable' : 'removeAssigneesFromAssignable',
    'assignableId: $subject, assigneeIds: [$user]',
  );

const createLabelMutation = `mutation($repository: ID!, $name: String!, $color: String!) { done: createLabel(input: { repositoryId: $repository, name: $name, color: $color }) { label { id } } }`;

// Closed as completed, and reopened, as the REST edit records them.
const closeMutation = mutation(
  '$subject: ID!',
  'closeIssue',
  'issueId: $subject, stateReason: COMPLETED',
);

const reopenMutation = mutation(
  '$subject: ID!',
  'reopenIssue',
  'issueId: $subject',
);

const send = async (
  fetch: Fetch,
  projectId: string,
  request: [document: string, variables: Record<string, string>],
): Promise<void> => {
  await graphqlData(fetch, projectId, graphqlRequest(...request));
};

// As REST does, a label put on an Issue is made first when the repository has none of that name.
export async function labelOverGraphql(
  fetch: Fetch,
  target: Located,
  { name, on }: { name: string; on: boolean },
): Promise<void> {
  const ids = await idsOf(fetch, target, { label: name });

  if (on && ids.label === '')
    ids.label = await createLabel(fetch, target, {
      repository: ids.repository,
      name,
    });

  await send(fetch, target.projectId, [
    labelMutation(on),
    {
      subject: required(ids.issue, `Issue #${target.number}`),
      label: required(ids.label, `label '${name}'`),
    },
  ]);
}

export async function assigneeOverGraphql(
  fetch: Fetch,
  target: Located,
  { login, on }: { login: string; on: boolean },
): Promise<void> {
  const ids = await idsOf(fetch, target, { login });

  await send(fetch, target.projectId, [
    assigneeMutation(on),
    {
      subject: required(ids.issue, `Issue #${target.number}`),
      user: required(ids.user, `person '${login}'`),
    },
  ]);
}

async function createLabel(
  fetch: Fetch,
  target: Located,
  { repository, name }: { repository: string; name: string },
): Promise<string> {
  const data = await graphqlData(
    fetch,
    target.projectId,
    graphqlRequest(createLabelMutation, {
      repository: required(repository, target.repository),
      name,
      color: defaultLabelColor,
    }),
  );

  return idAt(data, 'done', 'label', 'id');
}

export async function createLabelOverGraphql(
  fetch: Fetch,
  target: Located,
  name: string,
): Promise<void> {
  const ids = await idsOf(fetch, target, {});

  await createLabel(fetch, target, { repository: ids.repository, name });
}

export async function statusOverGraphql(
  fetch: Fetch,
  target: Located,
  open: boolean,
): Promise<void> {
  const ids = await idsOf(fetch, target, {});

  await send(fetch, target.projectId, [
    open ? reopenMutation : closeMutation,
    {
      subject: required(ids.issue, `Issue #${target.number}`),
    },
  ]);
}

type ListName = 'labels' | 'assignableUsers';

const listQuery = (list: ListName, fields: string): string =>
  `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    ${list}(first: ${perPage}, after: $after) { pageInfo { hasNextPage endCursor } nodes { ${fields} } }
  }
}`;

const fieldsOf: Record<ListName, string> = {
  labels: 'name color',
  assignableUsers: 'login',
};

type Page = { nodes: Json[]; after: string | null };

const pageOf = (data: Json, list: ListName): Page => {
  const connection = at(data, 'repository', list);
  const nodes = pick(connection, 'nodes');

  if (!Array.isArray(nodes))
    throw new Error('GitHub returned an invalid list.');

  const more = at(connection, 'pageInfo', 'hasNextPage') === true;

  return {
    nodes,
    after: more ? nonEmpty(at(connection, 'pageInfo', 'endCursor')) : null,
  };
};

// Every entry of one repository list, up to the pages the REST read takes, in GitHub's REST shape.
export async function listOverGraphql(
  fetch: Fetch,
  { repository, projectId }: Target,
  list: ListName,
): Promise<Json[]> {
  const [owner, name] = split(repository);
  const query = listQuery(list, fieldsOf[list]);
  const found: Json[] = [];
  let after: string | null = null;

  for (let page = 1; page <= maxPages; page += 1) {
    const read = pageOf(
      await graphqlData(
        fetch,
        projectId,
        graphqlRequest(query, { owner, name, after }),
      ),
      list,
    );

    found.push(...read.nodes);
    after = read.after;

    if (after === null) break;
  }

  return found;
}
