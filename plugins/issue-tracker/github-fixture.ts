import {
  fixtureServices,
  type FixtureAnswer,
  type FixtureRequest,
  type FixtureServices,
} from '@argo/plugin-kit/testing';
import {
  answer,
  graphqlAnswer,
  secondToken,
  tokenOf,
} from './github-fixture-data';
import { childNumber, parentNumber } from './github-issue-nodes';
import { githubOutage, type GitHubOutage } from './github-outage';
import { parseJson, pick } from './json';

const slowRefusalMs = 1000;

const unauthorized = 401;

const forbidden = 403;

const unprocessable = 422;

// What the device flow's token endpoint answers, one reply for each poll.
type PollReply = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

export type GitHubFixture = FixtureServices & {
  // The replies the token endpoint gives from now on, in order; the last repeats.
  script: (...replies: PollReply[]) => void;
  // Every token GitHub accepts; empty means every call is a 401.
  accepted: Set<string>;
  graphqlCalls: () => FixtureRequest[];
  closeIssue: (number: number) => void;
  keepIssueEdits: () => void;
  delayIssues: (ms: number) => void;
  down: GitHubOutage['down'];
};

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));

async function patch(
  request: FixtureRequest,
  state: State,
): Promise<FixtureAnswer> {
  if (!request.path.endsWith(`/issues/${childNumber}`)) {
    if (state.keepIssueEdits) saveIssueStatus(state, request.body);

    return answer(JSON.stringify({ number: parentNumber }));
  }

  // Slow enough for the App to draw the new status before it rolls back.
  await sleep(slowRefusalMs);

  return answer(
    JSON.stringify({ message: 'Could not close the issue.' }),
    unprocessable,
  );
}

function saveIssueStatus(state: State, body: string): void {
  const status = pick(parseJson(body), 'state');

  if (status === 'closed') state.closedIssues.add(parentNumber);

  if (status === 'open') state.closedIssues.delete(parentNumber);
}

// Who a token signs in: the second token is another person.
const userAnswer = (request: FixtureRequest): FixtureAnswer =>
  answer(
    JSON.stringify({
      login: tokenOf(request) === secondToken ? 'hubot' : 'octocat',
    }),
  );

function api(
  request: FixtureRequest,
  state: State,
): FixtureAnswer | Promise<FixtureAnswer> {
  if (request.path === '/user') return userAnswer(request);

  if (request.method === 'PATCH') return patch(request, state);

  return answer(graphqlAnswer(request, state.closedIssues));
}

type State = {
  replies: PollReply[];
  polled: number;
  issueDelay: number;
  closedIssues: Set<number>;
  keepIssueEdits: boolean;
};

const deviceCode = (): FixtureAnswer =>
  answer(
    JSON.stringify({
      device_code: 'device-1',
      user_code: 'WDJB-MJHT',
      verification_uri: 'https://github.com/login/device',
      expires_in: 900,
      interval: 1,
    }),
  );

function tokenPoll(state: State): FixtureAnswer {
  const reply = state.replies[Math.min(state.polled, state.replies.length - 1)];

  state.polled += 1;

  return answer(JSON.stringify(reply));
}

const githubCom = (state: State, request: FixtureRequest): FixtureAnswer =>
  request.path === '/login/device/code' ? deviceCode() : tokenPoll(state);

const missingUserAgent = (): FixtureAnswer =>
  answer(
    JSON.stringify({
      message: 'Please make sure your request has a User-Agent header',
    }),
    forbidden,
  );

const apiWithToken = (
  accepted: Set<string>,
  request: FixtureRequest,
  state: State,
): FixtureAnswer | Promise<FixtureAnswer> => {
  // GitHub's API refuses a request with no User-Agent before it looks at the token.
  if (!request.headers['user-agent']) return missingUserAgent();

  return accepted.has(tokenOf(request))
    ? api(request, state)
    : answer(JSON.stringify({ message: 'Bad credentials' }), unauthorized);
};

const handle =
  (state: State, accepted: Set<string>) =>
  async (request: FixtureRequest): Promise<FixtureAnswer> => {
    if (request.body.includes('issue(number:')) await sleep(state.issueDelay);

    return request.host === 'github.com'
      ? githubCom(state, request)
      : apiWithToken(accepted, request, state);
  };

/*
 * GitHub as the tracker meets it: the device-flow endpoints on `github.com`, and the user, GraphQL and Issue endpoints
 * on `api.github.com`, over a certificate the test trusts. A call with no User-Agent is a 403, and one with a token it does not accept a 401.
 */
export async function githubFixture(): Promise<GitHubFixture> {
  const state: State = {
    replies: [{ access_token: 'token-1' }],
    polled: 0,
    issueDelay: 0,
    closedIssues: new Set(),
    keepIssueEdits: false,
  };

  const accepted = new Set(['token-1', 'token-2']);

  const outage = githubOutage();
  const handler = outage.around(handle(state, accepted));
  const services = await fixtureServices(handler);

  return fixtureControls({ services, state, accepted, outage });
}

type FixtureState = {
  services: FixtureServices;
  state: State;
  accepted: Set<string>;
  outage: GitHubOutage;
};

function fixtureControls(input: FixtureState): GitHubFixture {
  const { services, state, accepted, outage } = input;

  return {
    ...services,
    script: scripted(state),
    accepted,
    delayIssues: delaying(state),
    closeIssue: (number) => void state.closedIssues.add(number),
    keepIssueEdits: () => {
      state.keepIssueEdits = true;
    },
    down: outage.down,
    graphqlCalls: () =>
      services.requests.filter(({ path }) => path === '/graphql'),
  };
}

const scripted =
  (state: State): GitHubFixture['script'] =>
  (...next) => {
    state.replies = next;
    state.polled = 0;
  };

const delaying =
  (state: State): GitHubFixture['delayIssues'] =>
  (ms) => {
    state.issueDelay = ms;
  };
