import type { SessionInfo } from '@repo/contracts';
import { activeSessions, projectsList, sessionRows } from '@repo/mocks/app';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type JSX, type ReactNode, useMemo } from 'react';
import {
  ServerScopeContext,
  type AppServer,
  ServerConnectionsContext,
  ServersContext,
} from '#features/servers';
import { defaultSessionsView, type SessionsView } from '#features/sessions';
import type { Navigate } from '#lib/product/navigation/navigation';
import { LiveSessionList } from '../../src/screens/sessions/live-session-list';
import { SessionsSectionList } from '../../src/screens/sessions/sessions-section-list';
import { useSessionsServerFilter } from '../../src/screens/sessions/use-sessions-server-filter';
import { ServerScope } from '../../src/server-scope';
import {
  type LiveSessionListFixture,
  liveSessionListFixture,
} from './live-session-list.mocks';

const noop = (): void => {};

export const offlineUrl = 'ws://127.0.0.1:1';

const macBookPro: AppServer = {
  id: 'macbook-pro',
  name: 'MacBook Pro',
  serverDevice: true,
  url: offlineUrl,
};

const macMini: AppServer = {
  id: 'mac-mini',
  name: 'Mac mini',
  serverDevice: false,
  url: offlineUrl,
};

export const miniProjectId = 'mini-project';

export const longPairedServerName =
  'Mac mini in the downstairs studio and workshop';

const newestOnMacBookPro = Math.max(
  ...activeSessions.sessions.flatMap((s) => [s.activityAt, s.createdAt]),
);

// The Mac mini's own Sessions in its own Project; the newest is active a minute after every Session on the MacBook Pro.
export const miniSession: SessionInfo = {
  ...sessionRows.needsInput,
  sessionId: 'mini:voice-accent',
  projectId: miniProjectId,
  title: 'Research · GPT-Live voice accent',
  createdAt: newestOnMacBookPro + 60_000,
  activityAt: newestOnMacBookPro + 60_000,
};

const miniSessions: SessionInfo[] = [
  miniSession,
  {
    ...sessionRows.running,
    sessionId: 'mini:undertone-glow',
    projectId: miniProjectId,
    title: 'Feature · Voice Undertone glow',
    createdAt: newestOnMacBookPro + 30_000,
    activityAt: newestOnMacBookPro - 30_000,
  },
  {
    ...sessionRows.failed,
    sessionId: 'mini:flaky-storybook',
    projectId: miniProjectId,
    title: 'Fix flaky Storybook reading-place test',
    activityAt: newestOnMacBookPro - 600_000,
  },
];

// Which Servers' tabs carry an attention dot.
export type ServerAttention = 'none' | 'paired' | 'every';

export interface TwoServerFixture {
  macBookPro: LiveSessionListFixture;
  macMini: LiveSessionListFixture;
  // A third paired Server, for strips with more tabs than the bar fits.
  third?: { server: AppServer; source: LiveSessionListFixture };
}

export function twoServerFixture(sharedProject = false): TwoServerFixture {
  const [project] = projectsList;

  if (!project) throw new Error('The fixture lists no Project');

  const queryClient = new QueryClient();

  const ownListing = sharedProject
    ? {
        projects: [project],
        sessions: {
          sessions: activeSessions.sessions
            .slice(0, 1)
            .map((row) => ({ ...row, projectId: project.id })),
          nextCursor: null,
        },
      }
    : undefined;

  return {
    macBookPro: liveSessionListFixture(ownListing, macBookPro.id, queryClient),
    macMini: liveSessionListFixture(
      {
        sessions: {
          sessions: sharedProject
            ? miniSessions.map((row) => ({ ...row, projectId: project.id }))
            : miniSessions,
          nextCursor: null,
        },
        projects: sharedProject
          ? [project]
          : [{ ...project, id: miniProjectId, name: 'argo-universal' }],
      },
      macMini.id,
      queryClient,
    ),
  };
}

const rowsPerServer = 50;

const newRowsPerServer = 8;

function numberedSessions(
  device: 'Book' | 'Mini',
  first: number,
  count: number,
): SessionInfo[] {
  const [project] = projectsList;

  if (!project) throw new Error('The fixture lists no Project');

  return Array.from({ length: count }, (_, offset) => {
    const number = first + offset;
    const time = newestOnMacBookPro + number * 2 + (device === 'Book' ? 1 : 0);

    return {
      ...sessionRows.idle,
      sessionId: `${device.toLowerCase()}-${number}`,
      projectId: project.id,
      title: `${device} Session ${number}`,
      createdAt: time,
      activityAt: time,
    };
  });
}

const numberedServer = (
  device: 'Book' | 'Mini',
  queryClient: QueryClient,
): LiveSessionListFixture =>
  liveSessionListFixture(
    {
      projects: projectsList.slice(0, 1),
      sessions: {
        sessions: numberedSessions(device, 1, rowsPerServer).reverse(),
        nextCursor: null,
      },
    },
    device === 'Book' ? macBookPro.id : macMini.id,
    queryClient,
  );

// Both Servers list the same Project id, but each has its own flat list.
export function largeTwoServerFixture(): TwoServerFixture {
  const queryClient = new QueryClient();

  return {
    macBookPro: numberedServer('Book', queryClient),
    macMini: numberedServer('Mini', queryClient),
  };
}

// Sessions arrive at the front while that Server's first rows are on screen.
export function addNewRows(
  server: LiveSessionListFixture,
  device: 'Book' | 'Mini',
): void {
  for (const session of numberedSessions(
    device,
    rowsPerServer + 1,
    newRowsPerServer,
  ))
    server.sendSession(session);
}

function heldConnections(
  fixture: TwoServerFixture,
): React.ContextType<typeof ServerConnectionsContext> {
  const sources: [string, LiveSessionListFixture][] = [
    [macBookPro.id, fixture.macBookPro],
    [macMini.id, fixture.macMini],
  ];

  if (fixture.third)
    sources.push([fixture.third.server.id, fixture.third.source]);

  return new Map(
    sources.map(([id, source]) => [
      id,
      {
        client: source.client,
        connection: source.connection,
        close: () => Promise.resolve(),
      },
    ]),
  );
}

function useHeldServers({
  fixture,
  look,
  pairedPhone,
  pairedServerName,
}: {
  fixture: TwoServerFixture;
  look: (id: string) => void;
  pairedPhone: boolean;
  pairedServerName: string;
}): {
  servers: React.ContextType<typeof ServersContext>;
  connections: React.ContextType<typeof ServerConnectionsContext>;
} {
  return useMemo(
    () => ({
      servers: {
        servers: [
          { ...macBookPro, serverDevice: !pairedPhone },
          { ...macMini, name: pairedServerName },
          ...(fixture.third ? [fixture.third.server] : []),
        ],
        lookingAt: macBookPro.id,
        look: (id) => {
          if (id !== macBookPro.id) look(id);
        },
        add: noop,
        remove: noop,
      },
      connections: heldConnections(fixture),
    }),
    [fixture, look, pairedPhone, pairedServerName],
  );
}

// The Sessions list on the MacBook Pro's desktop App, holding a Connection to the Mac mini too (ADR-0022).
export function TwoServerSessionListPreview({
  fixture,
  view = defaultSessionsView,
  pairedPhone = false,
  pairedServerName = macMini.name,
  attention = 'none',
  look = noop,
  navigate,
}: {
  fixture: TwoServerFixture;
  view?: SessionsView;
  pairedPhone?: boolean;
  pairedServerName?: string;
  attention?: ServerAttention;
  look?: (id: string) => void;
  navigate?: Navigate;
}): JSX.Element {
  return (
    <HeldServers {...{ fixture, look, pairedPhone, pairedServerName }}>
      {navigate ? (
        <SessionsSectionList
          sessions={{
            query: '',
            onQueryChange: noop,
            view,
            onViewChange: noop,
          }}
          navigate={navigate}
        />
      ) : (
        <StandaloneList view={view} attention={attention} />
      )}
    </HeldServers>
  );
}

// An App on the MacBook Pro holding a Connection to the Mac mini, looking at the MacBook Pro.
export function HeldServers({
  children,
  ...servers
}: Parameters<typeof useHeldServers>[0] & {
  children: ReactNode;
}): JSX.Element {
  const held = useHeldServers(servers);

  return (
    <ServersContext.Provider value={held.servers}>
      <ServerConnectionsContext.Provider value={held.connections}>
        <ServerScopeContext.Provider value={ServerScope}>
          <QueryClientProvider client={servers.fixture.macBookPro.queryClient}>
            <ServerScope serverId={macBookPro.id}>{children}</ServerScope>
          </QueryClientProvider>
        </ServerScopeContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}

function StandaloneList({
  view,
  attention,
}: {
  view: SessionsView;
  attention: ServerAttention;
}): JSX.Element {
  const filter = useSessionsServerFilter();

  const serverFilter = {
    ...filter,
    servers: filter.servers.map((server) => ({
      ...server,
      needsAttention:
        attention === 'every' ||
        (attention === 'paired' && server.id === macMini.id),
    })),
  };

  return (
    <LiveSessionList
      query=""
      onQueryChange={noop}
      view={view}
      serverFilter={serverFilter}
      onNewSession={noop}
    />
  );
}
