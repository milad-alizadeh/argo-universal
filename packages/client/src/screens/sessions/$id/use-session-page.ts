import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import { use, useCallback, useMemo } from 'react';
import { useInstalledAgents } from '#features/agents';
import { useBlobUrl } from '#features/connection';
import {
  closePanel,
  type SessionSimulator,
  type SessionPanelState,
  useListedTitle,
  useSessionPanelState,
  useSessionWork,
  useShowUnarchivedSession,
} from '#features/sessions';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { renderSubagentFeed } from './connected-subagent-feed';
import type { SessionPluginCard } from './sections/plugin-card-section';
import type { SessionDetailViewProps } from './session-detail-view';
import {
  type SessionDetailViewSources,
  useSessionDetailProps,
} from './session-detail-view-props';
import { withListedTitle } from './session-page-title';
import { offeredWith, withPluginCards } from './session-plugin-cards';
import { useSimulatorScreen } from './simulator-screen-page';
import { useConnectedFeed, type ConnectedFeed } from './use-connected-feed';
import { useFeedRequests } from './use-feed-requests';
import { useMarkSeen, usePageShown } from './use-mark-seen';
import { useSessionCallout } from './use-session-callout';
import { useChangedSession } from './use-session-changes';
import { useSessionLink } from './use-session-link';
import { useSessionReadOptions } from './use-session-read-options';
import { useSessionRuns } from './use-session-runs';
import { useSessionSimulator } from './use-session-simulator';
import { useTurnEndHaptic } from './use-turn-end-haptic';
import { useWithSessionBar } from './use-with-session-bar';
import { useWithSessionPullRequests } from './use-with-session-pull-requests';
import {
  type CardSession,
  type WorkbenchCards,
  useWorkbenchCards,
} from './use-workbench-cards';

// The Session the page draws, and whether it draws as iOS's long-press preview.
export interface SessionPage {
  sessionId: string;
  preview: boolean;
}

// What the page draws, the Plugin cards in it, which its header toggles, and the Session and Project they draw for.
export interface OpenedSession {
  props: SessionDetailViewProps;
  cards: WorkbenchCards;
  session: CardSession;
  seenRevision: number;
}

// Everything one Session page reads, with the Plugin cards it has open folded into its props (ADR-0035).
export function useSessionPage(page: SessionPage): OpenedSession {
  // A retained page its Session list hides keeps what it holds and does none of its live work.
  const shown = use(RetainedPageVisibility);
  const sources = useConnectedFeed(page.sessionId, shown);

  useShowUnarchivedSession(page.sessionId, sources.feed.reload);

  const session = {
    sessionId: page.sessionId,
    projectId: sources.feed.snapshot?.projectId,
  };

  const panels = useSessionPanelState(page.sessionId);
  const [, keepPanels] = panels;

  const closeCardTab = useCallback(
    (key: string) => keepPanels((current) => closePanel(current, key)),
    [keepPanels],
  );

  const cards = useWorkbenchCards(session, closeCardTab);
  const seen = useFeedReading(page, sources.feed, shown);

  return {
    props: useSessionViewProps(
      { ...page, panels, onAtEndChange: seen.onAtEndChange },
      cards.open,
      sources,
    ),
    cards,
    session,
    seenRevision: seen.revision,
  };
}

/*
 * What the reader sees of the Feed: the revision marked seen, and the haptic of a Turn ending, felt only while the
 * Session list shows the page and it is in front of the person (focused, the App active, not a long-press preview).
 */
function useFeedReading(
  page: SessionPage,
  feed: ConnectedFeed['feed'],
  listed: boolean,
): ReturnType<typeof useMarkSeen> {
  const inFront = usePageShown(page.preview);
  const { snapshot, ready, view } = feed;

  useTurnEndHaptic(
    {
      sessionId: page.sessionId,
      shown: listed && inFront,
      running: snapshot ? snapshot.state !== 'idle' : false,
    },
    ready ? view?.items : undefined,
  );

  return useMarkSeen(feed.revision, inFront);
}

type SessionPageState = SessionPage & {
  panels: SessionPanelState;
  onAtEndChange: SessionDetailViewSources['onAtEndChange'];
};

type SessionSurroundings =
  | 'agents'
  | 'navigate'
  | 'imageUrl'
  | keyof ReturnType<typeof useSessionLink>
  | 'elicitation'
  | 'permission'
  | 'onStartReached'
  | 'onAtEndChange'
  | 'shells'
  | 'inspectorPanels';

function useSessionSurroundings(
  { sessionId, panels, onAtEndChange }: SessionPageState,
  offered: ReturnType<typeof offeredWith>,
  { feed }: ConnectedFeed,
): Pick<SessionDetailViewSources, SessionSurroundings> {
  const { loadOlder } = feed;

  return {
    onStartReached: useCallback(() => void loadOlder(), [loadOlder]),
    ...useFeedRequests(sessionId, feed),
    ...useSessionWork(sessionId, feed.snapshot, { offered, kept: panels }),
    agents: useInstalledAgents(),
    navigate: useNavigateFromShown(),
    imageUrl: useBlobUrl(),
    ...useSessionLink({ sessionId, resumeFeed: feed.resumeAfterCommand }),
    onAtEndChange,
  };
}

function useSessionViewProps(
  page: SessionPageState,
  cards: readonly SessionPluginCard[],
  sources: ConnectedFeed,
): SessionDetailViewProps {
  const { sessionId } = page;

  const props = usePageProps(page, cards, sources);
  const changed = useChangedSession({ sessionId, props, feed: sources.feed });
  const bar = useWithSessionBar(sessionId, sources.feed, changed);
  const changes = useWithSessionPullRequests(sessionId, sources.feed, bar);

  const schedules = hasFollowUps(sources.schedules)
    ? sources.schedules
    : undefined;

  const listedTitle = useListedTitle(sessionId);

  return withListedTitle(
    withPluginCards(withAgentFeed(changes), cards, schedules),
    listedTitle,
  );
}

function usePageCallout(
  sessionId: string,
  sources: ConnectedFeed,
  agents: SessionDetailViewSources['agents'],
): Pick<SessionDetailViewSources, 'options' | 'callouts'> {
  const options = useSessionReadOptions(sessionId, sources.feed);

  const callouts = useSessionCallout({
    sessionId,
    agents,
    discovery: options,
    ...sources,
  });

  return { options, callouts };
}

const withAgentFeed = (
  props: SessionDetailViewProps,
): SessionDetailViewProps =>
  props.state === 'open' ? { ...props, renderSubagentFeed } : props;

const hasFollowUps = (schedules: ConnectedFeed['schedules']): boolean =>
  schedules.canCreate || schedules.items.length > 0;

interface CheckoutWork {
  runs: ReturnType<typeof useSessionRuns>;
  simulator: ReturnType<typeof useSessionSimulator>;
}

// What the Checkout runs, and its Simulator, both watched only while the Session is shown, open and unarchived.
function useCheckoutWork(
  sessionId: string,
  shown: false | ConnectedFeed,
): CheckoutWork {
  const active =
    shown !== false &&
    shown.feed.ready &&
    shown.feed.snapshot?.archivedAt === null;

  const runs = useSessionRuns(sessionId, active);
  const simulator = useSessionSimulator(sessionId, active);
  const metro = runs.runs.find(({ name }) => name === simulator.status.appRun);
  const { onStart } = runs;

  const metroRun = useMemo(
    (): SessionSimulator['metroRun'] =>
      metro && {
        status: metro.status,
        onStart: () => onStart(metro.name),
      },
    [metro, onStart],
  );

  const withMetro = useMemo(
    () => ({ ...simulator, metroRun }),
    [simulator, metroRun],
  );

  return { runs, simulator: withMetro };
}

function usePageProps(
  page: SessionPageState,
  cards: readonly SessionPluginCard[],
  sources: ConnectedFeed,
): SessionDetailViewProps {
  const { sessionId, preview } = page;
  const shown = use(RetainedPageVisibility);

  const { runs, simulator } = useCheckoutWork(
    sessionId,
    shown && !preview && sources,
  );

  const onShowSimulator = useSimulatorScreen(simulator);
  const runNames = runs.runs.map(({ name }) => name);
  const terminalIds = runs.shells?.map(({ id }) => id);

  const surroundings = useSessionSurroundings(
    page,
    offeredWith(cards, hasFollowUps(sources.schedules), {
      runNames,
      terminalIds,
      simulator: simulator.status.available,
    }),
    sources,
  );

  const reads = usePageCallout(sessionId, sources, surroundings.agents);

  // What the view draws, from the Session's own sources and everything the page read around it.
  const props = useSessionDetailProps({
    sessionId,
    ...sources,
    ...surroundings,
    ...reads,
  });

  return props.state === 'open'
    ? { ...props, runs, simulator, onShowSimulator }
    : props;
}
