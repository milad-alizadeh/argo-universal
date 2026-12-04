import { operationFeedRowId } from '@repo/contracts/operations';
import { agentsList, sessionRows } from '@repo/mocks/app';
import type { ComponentProps } from 'react';
import type { SessionRow } from '#features/sessions';
import { call } from '../../view/feed-row-facts.mocks';
import type { StartedSession } from '../../view/feed-view';
import { startedSessionsItem } from '../../view/started-sessions';

// What a Sessions list row draws for one Session, without its callbacks.
export type SessionRowFixture = Omit<
  ComponentProps<typeof SessionRow>,
  'onSelect'
>;

const [claude, codex] = agentsList;

const runningSession = {
  session: {
    ...sessionRows.withPlan,
    title: 'Feed video scrubbing',
    shells: { running: 1, total: 1 },
  },
  logo: codex?.icon ?? '',
  age: 'now',
} satisfies SessionRowFixture;

const needsInputSession = {
  session: {
    ...sessionRows.needsInput,
    title: 'Lightbox swipe to dismiss',
    plan: { done: 3, total: 5 },
  },
  logo: claude?.icon ?? '',
  age: '1m',
} satisfies SessionRowFixture;

// A Session that finished and opened its pull request: unread until someone looks at it.
const doneWithPullRequest = {
  session: { ...sessionRows.unread, title: 'Unused import in chart fence' },
  logo: codex?.icon ?? '',
  pullRequest: { number: 46, stage: 'open' },
  age: '4m',
} satisfies SessionRowFixture;

const failedSession = {
  session: { ...sessionRows.failed, title: 'Android Composer inset' },
  logo: claude?.icon ?? '',
  age: '9m',
} satisfies SessionRowFixture;

// Board A's order: running, needs input, done with a pull request, failed.
export const startedSessionFixtures: readonly SessionRowFixture[] = [
  runningSession,
  needsInputSession,
  doneWithPullRequest,
  failedSession,
];

// A Session with the finished `session.new` call that started it.
const started = (
  { session }: SessionRowFixture,
  n: number,
): StartedSession => ({
  sessionId: session.sessionId,
  row: call({
    id: operationFeedRowId(`start-${n}`),
    toolCallId: `start-${n}`,
    position: n,
    name: 'session.new',
    title: 'Start Session',
    kind: 'other',
    state: 'settled',
    status: 'completed',
    rawOutput: { sessionId: session.sessionId },
  }),
});

const [running, ...others] = startedSessionFixtures.map(started);

if (!running) throw new Error('Needs a started Session');

export const startedTogether = {
  item: startedSessionsItem(running, ...others),
};

export const startedAlone = { item: startedSessionsItem(running) };
