import type {
  ProjectInfo,
  ProjectsListOutput,
  SessionInfo,
  SessionListOutput,
} from '@repo/contracts';
import type { ProjectSchedule } from '@repo/contracts/operations';
import {
  sessionRowSlotId,
  type SlotItems,
  SlotItemsInput,
  type SlotContextOf,
} from '@repo/contracts/plugins/wire';
import type { AppRouter } from '@repo/engine/router';
import { activeSessions, agentsList, projectsList } from '@repo/mocks/app';
import {
  focusManager,
  QueryClientProvider,
  QueryClient,
} from '@tanstack/react-query';
import {
  createTRPCClient,
  type OperationLink,
  TRPCClientError,
  type TRPCClient,
  type TRPCLink,
} from '@trpc/client';
import { observable, type Observer } from '@trpc/server/observable';
import { type JSX, type ReactNode, useEffect, useState } from 'react';
import {
  type Connection,
  ConnectionContext,
  type ConnectionState,
  TRPCProvider,
} from '#features/connection';
import { defaultSessionsView } from '#features/sessions';
import { ownServerId } from '#lib/product/server-scope';
import { keepServerLists, keepServerQueries } from '../../src/query-cache';
import { LiveSessionList } from '../../src/screens/sessions/live-session-list';
import { useSessionsServerFilter } from '../../src/screens/sessions/use-sessions-server-filter';
import { keyedTrpc } from '../keyed-trpc.mocks';

const noop = (): void => {};

interface Link {
  state: ConnectionState;
  listeners: Set<() => void>;
}

function connectionOf(link: Link): Connection {
  return {
    state: () => link.state,
    subscribe: (listener) => {
      link.listeners.add(listener);

      return () => void link.listeners.delete(listener);
    },
    nextAttempt: () => Promise.resolve(),
    watch: noop,
    background: noop,
    foreground: noop,
    nudge: noop,
    networkChanged: noop,
    retry: noop,
    refuse: noop,
    stop: noop,
  };
}

type Wire = Observer<
  { result: { type: 'data'; data: unknown } | { type: 'started' } },
  TRPCClientError<AppRouter>
>;

interface Screen {
  // Shows or hides the list, as leaving it and returning to it do.
  show: (shown: boolean) => void;
  // The preview hands over how it shows or hides the list.
  attach: (show: (shown: boolean) => void) => void;
}

function screenFixture(): Screen {
  let showList: (shown: boolean) => void = noop;

  return {
    show: (shown) => showList(shown),
    attach: (show) => {
      showList = show;
    },
  };
}

type RowContext = SlotContextOf<typeof sessionRowSlotId>;

export interface LiveSessionListFixture {
  screen: Screen;
  queryClient: QueryClient;
  client: TRPCClient<AppRouter>;
  connection: Connection;
  // How many `session.list` reads reached the Server.
  listReads: () => number;
  // The original Session and Project ids in the latest row subscription at this Server's wire.
  rowContexts: () => readonly RowContext[];
  sendRowItems: (items: SlotItems) => void;
  // How many `session.list` reads are on their way.
  listFetching: () => number;
  // How many `session.listUpdates` subscriptions started.
  listUpdatesStarted: () => number;
  // Ends the open `session.listUpdates` subscription with an error, as a dropped socket does.
  dropListUpdates: () => void;
  // Holds `agent.list` unanswered until `releaseAgents`, as a slow Server does.
  holdAgents: () => void;
  releaseAgents: () => void;
  // The window regains focus, as the App returns to the foreground.
  returnToForeground: () => void;
  // Moves the Connection to another state, as an outage and its recovery do.
  connect: (state: ConnectionState) => void;
  // The Server registers a Project the App did not ask for, as `project.add` from an Agent's Operation does.
  registerProject: (project: ProjectInfo) => void;
  // The Server lists a new Session and sends it over `session.listUpdates`.
  sendSession: (session: SessionInfo) => void;
}

interface ServerState {
  listReads: number;
  rowContexts: readonly RowContext[];
  rowWire: Wire | undefined;
  rowItems: SlotItems;
  updatesStarted: number;
  updatesWire: Wire | undefined;
  agentsHeld: boolean;
  waitingForAgents: Wire[];
  projects: ProjectsListOutput;
  sessions: SessionListOutput;
  schedules?: ProjectSchedule[];
}

type Answer =
  | SessionListOutput
  | ProjectsListOutput
  | ProjectSchedule[]
  | typeof agentsList;

const answer = (wire: Wire, data: Answer): void => {
  wire.next({ result: { type: 'data', data } });
  wire.complete();
};

// The link answers the lists and their updates. The test controls Plugin updates.
function serverLink(state: ServerState): TRPCLink<AppRouter> {
  const forward: OperationLink<AppRouter> = ({
    op,
  }): ReturnType<OperationLink<AppRouter>> =>
    observable((wire: Wire): (() => void) | undefined => {
      switch (op.path) {
        case 'session.listUpdates':
          state.updatesStarted += 1;
          state.updatesWire = wire;
          wire.next({ result: { type: 'started' } });
          break;
        case 'session.list':
          state.listReads += 1;
          answer(wire, state.sessions);
          break;
        case 'project.list':
          answer(wire, state.projects);
          break;
        case 'project.scheduleList':
          answer(wire, state.schedules ?? []);
          break;
        case 'agent.list':
          if (state.agentsHeld) state.waitingForAgents.push(wire);
          else answer(wire, agentsList);
          break;
        case 'plugins.slotItems': {
          const input = SlotItemsInput.safeParse(op.input).data;

          if (input?.slotId === sessionRowSlotId) {
            state.rowContexts = input.contexts;
            state.rowWire = wire;
            wire.next({ result: { type: 'started' } });
            wire.next({ result: { type: 'data', data: state.rowItems } });

            return () => {
              if (state.rowWire !== wire) return;
              state.rowWire = undefined;
              state.rowContexts = [];
            };
          }

          break;
        }

        default:
      }

      return undefined;
    });

  return () => forward;
}

function releaseAgents(state: ServerState): void {
  state.agentsHeld = false;

  for (const wire of state.waitingForAgents.splice(0)) answer(wire, agentsList);
}

// What changes on the Server without the App asking: a Project registered elsewhere, and a Session it lists and sends.
function serverChanges(
  state: ServerState,
): Pick<
  LiveSessionListFixture,
  'registerProject' | 'sendSession' | 'sendRowItems'
> {
  return {
    registerProject: (project) => {
      state.projects = [...state.projects, project];
    },
    sendRowItems: (items) => {
      state.rowItems = items;
      state.rowWire?.next({ result: { type: 'data', data: items } });
    },
    sendSession: (session) => {
      state.sessions = {
        ...state.sessions,
        sessions: [session, ...state.sessions.sessions],
      };
      state.updatesWire?.next({
        result: { type: 'data', data: { type: 'changed', session } },
      });
    },
  };
}

// What a Server lists; another Server's fixture lists Sessions and Projects of its own.
export interface ServerListing {
  sessions: SessionListOutput;
  projects: ProjectsListOutput;
  // The Server's Schedules; none when left out.
  schedules?: ProjectSchedule[];
}

const exampleListing: ServerListing = {
  sessions: activeSessions,
  projects: projectsList,
};

// A Server whose answers a fake link gives, counting the reads that reach it.
export function liveSessionListFixture(
  listing: ServerListing = exampleListing,
  serverId = ownServerId,
  queryClient = new QueryClient(),
): LiveSessionListFixture {
  const link: Link = { state: 'open', listeners: new Set() };

  const state: ServerState = {
    listReads: 0,
    rowContexts: [],
    rowWire: undefined,
    rowItems: {},
    updatesStarted: 0,
    updatesWire: undefined,
    agentsHeld: false,
    waitingForAgents: [],
    ...listing,
  };

  const client = createTRPCClient<AppRouter>({ links: [serverLink(state)] });

  // The on-device preview uses an in-memory link even if the App's Server is offline.
  queryClient.setDefaultOptions({ queries: { networkMode: 'always' } });

  // The App's own lists and their 30 s freshness.
  const trpc = keyedTrpc(client, queryClient, serverId);

  keepServerQueries(queryClient, serverId);
  keepServerLists(queryClient, trpc);

  return {
    queryClient,
    client,
    screen: screenFixture(),
    connection: connectionOf(link),
    listReads: () => state.listReads,
    rowContexts: () => state.rowContexts,
    listFetching: () => queryClient.isFetching(trpc.session.list.pathFilter()),
    listUpdatesStarted: () => state.updatesStarted,
    dropListUpdates: () =>
      state.updatesWire?.error(TRPCClientError.from(new Error('Socket lost'))),
    holdAgents: () => {
      state.agentsHeld = true;
    },
    releaseAgents: () => releaseAgents(state),
    returnToForeground: () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    },
    connect: (next) => {
      link.state = next;

      for (const listener of link.listeners) listener();
    },
    ...serverChanges(state),
  };
}

// Gives the window's focus back to the browser after a story forced it.
export const restoreWindowFocus = (): void =>
  focusManager.setFocused(undefined);

export function LiveSessionListPreview({
  fixture,
  children,
}: {
  fixture: LiveSessionListFixture;
  // What the Server's screens draw beside the list, such as a Session page.
  children?: ReactNode;
}): JSX.Element {
  const [shown, show] = useState(true);

  useEffect(() => {
    fixture.screen.attach(show);
  }, [fixture, show]);

  return (
    <ConnectionContext.Provider value={fixture.connection}>
      <QueryClientProvider client={fixture.queryClient}>
        <TRPCProvider
          trpcClient={fixture.client}
          queryClient={fixture.queryClient}
          keyPrefix={ownServerId}
        >
          {shown ? <OneServerList /> : null}
          {children}
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}

function OneServerList(): JSX.Element {
  const serverFilter = useSessionsServerFilter();

  return (
    <LiveSessionList
      query=""
      onQueryChange={noop}
      view={defaultSessionsView}
      serverFilter={serverFilter}
      onNewSession={noop}
    />
  );
}
