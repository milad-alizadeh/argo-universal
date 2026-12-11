import type { SessionNotification } from '@agentclientprotocol/sdk/unstable';
import type {
  FeedSubscribeOutput,
  SessionSnapshot,
  SessionUpdate,
  SubagentUpdate,
} from '@repo/contracts';
import { feedScenario } from '@repo/mocks/agent/feed-scenarios';
import type { ScriptedScenario } from '@repo/mocks/agent/scripted-scenario';
import { emptySessionInput, startAcpEngine } from './acp-engine';
import { plain } from './plain-feed';

export type AcpFeedUpdates = SessionNotification['update'][];

type AcpFeedCaller = Pick<Awaited<ReturnType<typeof startAcpEngine>>, 'caller'>;

const waitForFeedEvent = async <Found>(
  host: AcpFeedCaller,
  sessionId: string,
  {
    pick,
    expected,
  }: {
    pick: (event: FeedSubscribeOutput) => Found | undefined;
    expected: string;
  },
): Promise<Found> => {
  const events = await plain(
    host.caller.feed.subscribe({ sessionId, after: null }),
  );

  for await (const event of events) {
    const found = pick(event);

    if (found) return found;
  }

  throw new Error(`The Feed closed before the expected ${expected}`);
};

export const waitForAcpSnapshot = (
  host: AcpFeedCaller,
  sessionId: string,
  matches: (snapshot: SessionSnapshot) => boolean,
): Promise<SessionSnapshot> =>
  waitForFeedEvent(host, sessionId, {
    pick: (event) =>
      event.type === 'snapshot' && matches(event.snapshot)
        ? event.snapshot
        : undefined,
    expected: 'Session snapshot',
  });

// feed.page shows an unsettled row only once the Feed stores it, a second after its last change; feed.subscribe shows it at once.
export const waitForAcpRow = (
  host: AcpFeedCaller,
  sessionId: string,
  matches: (row: SessionUpdate) => boolean,
): Promise<SessionUpdate> =>
  waitForFeedEvent(host, sessionId, {
    pick: (event) =>
      event.type === 'row.upsert' && matches(event.row) ? event.row : undefined,
    expected: 'Session update',
  });

export const waitForAcpSessionIdle = async (
  host: Pick<Awaited<ReturnType<typeof startAcpEngine>>, 'caller'>,
  sessionId: string,
): Promise<void> => {
  await waitForAcpSnapshot(
    host,
    sessionId,
    (snapshot) => snapshot.state === 'idle' && snapshot.activeTurnId === null,
  );
};

type AcpFeedHost = {
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  sessionId: string;
};

export const openAcpFeedSession = async (
  updates: AcpFeedUpdates | ScriptedScenario,
  agentId = 'mock',
): Promise<AcpFeedHost> => {
  const host = await startAcpEngine(
    'steps' in updates ? updates : feedScenario(updates),
    undefined,
    agentId,
  );

  const created = await openFeedSession(host, agentId);

  await waitForAcpSessionIdle(host, created.sessionId);

  return { host, ...created };
};

const openFeedSession = (
  host: AcpFeedHost['host'],
  agentId: string,
): ReturnType<AcpFeedHost['host']['caller']['session']['new']> =>
  host.caller.session.new({
    ...emptySessionInput,
    agent: agentId,
    prompt: [{ type: 'text', text: 'Show the result' }],
  });

// The parent Feed's Subagent rows, in Feed order.
export const parentSubagentUpdates = async (
  host: Pick<Awaited<ReturnType<typeof startAcpEngine>>, 'caller'>,
  sessionId: string,
): Promise<SubagentUpdate[]> => {
  const page = await host.caller.feed.page({ sessionId, direction: 'tail' });

  if (page.hasOlder) throw new Error('The parent Feed is longer than one page');

  return page.rows.flatMap((row) =>
    row.sessionUpdate === 'subagent_update' ? [row] : [],
  );
};
