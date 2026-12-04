import type { SessionInfo } from '@repo/contracts';
import { activeSessions, projectsList, sessionRows } from '@repo/mocks/app';
import { QueryClientProvider } from '@tanstack/react-query';
import { type JSX, type ReactNode, useMemo } from 'react';
import { ConnectionContext, TRPCProvider } from '#features/connection';
import {
  type AnotherServerProps,
  AnotherServerContext,
  type AppServer,
  ServerConnectionsContext,
  ServersContext,
} from '#features/servers';
import { defaultSessionsView, type SessionsView } from '#features/sessions';
import type { Navigate } from '#lib/product/navigation/navigation';
import { ServerScopeProvider } from '#lib/product/server-scope';
import { AnotherServer } from '../../src/looked-at-server';
import { LiveSessionList } from '../../src/screens/sessions/live-session-list';
import { SessionsSectionList } from '../../src/screens/sessions/sessions-section-list';
import { useSessionsServerFilter } from '../../src/screens/sessions/use-sessions-server-filter';
import {
  type LiveSessionListFixture,
  liveSessionListFixture,
} from './live-session-list.mocks';

const noop = (): void => {};

const macBookPro: AppServer = {
  id: 'macbook-pro',
  name: 'MacBook Pro',
  serverDevice: true,
};

const macMini: AppServer = {
  id: 'mac-mini',
  name: 'Mac mini',
  serverDevice: false,
  url: 'ws://127.0.0.1:1',
};

const miniProjectId = 'mini-project';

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

export interface TwoServerFixture {
  macBookPro: LiveSessionListFixture;
  macMini: LiveSessionListFixture;
}

export function twoServerFixture(sharedProject = false): TwoServerFixture {
  const [project] = projectsList;

  if (!project) throw new Error('The fixture lists no Project');

  return {
    macBookPro: sharedProject
      ? liveSessionListFixture(
          {
            projects: [project],
            sessions: {
              sessions: activeSessions.sessions
                .slice(0, 1)
                .map((row) => ({ ...row, projectId: project.id })),
              nextCursor: null,
            },
          },
          macBookPro.id,
        )
      : liveSessionListFixture(undefined, macBookPro.id),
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

const numberedServer = (device: 'Book' | 'Mini'): LiveSessionListFixture =>
  liveSessionListFixture(
    {
      projects: projectsList.slice(0, 1),
      sessions: {
        sessions: numberedSessions(device, 1, rowsPerServer).reverse(),
        nextCursor: null,
      },
    },
    device === 'Book' ? macBookPro.id : macMini.id,
  );

// Both Servers list the same Project id, but each has its own flat list.
export function largeTwoServerFixture(): TwoServerFixture {
  return {
    macBookPro: numberedServer('Book'),
    macMini: numberedServer('Mini'),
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

interface ServerProps {
  server: AppServer;
  fixture: LiveSessionListFixture;
  children: ReactNode;
}

// One Server's providers as the App builds them: its Connection, its query client and its tRPC client.
function ServerProviders({
  server,
  fixture,
  children,
}: ServerProps): JSX.Element {
  return (
    <ConnectionContext.Provider value={fixture.connection}>
      <QueryClientProvider client={fixture.queryClient}>
        <TRPCProvider
          trpcClient={fixture.client}
          queryClient={fixture.queryClient}
          keyPrefix={server.id}
        >
          <ServerScopeProvider server={server}>{children}</ServerScopeProvider>
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}

function useHeldServers(
  fixture: TwoServerFixture,
  look: (id: string) => void,
): {
  servers: React.ContextType<typeof ServersContext>;
  connections: React.ContextType<typeof ServerConnectionsContext>;
  anotherServer: (props: AnotherServerProps) => JSX.Element;
} {
  return useMemo(
    () => ({
      servers: {
        servers: [macBookPro, macMini],
        lookingAt: macBookPro.id,
        // The App stays on the MacBook Pro here, so a page asked for after a switch opens at once.
        look: (id, options) => {
          if (id !== macBookPro.id) look(id);
          options?.open?.();
        },
        add: noop,
        remove: noop,
      },
      connections: new Map([
        [
          macMini.id,
          {
            client: fixture.macMini.client,
            connection: fixture.macMini.connection,
            close: () => Promise.resolve(),
          },
        ],
      ]),
      anotherServer: ({ children }: AnotherServerProps) => (
        <ServerProviders server={macMini} fixture={fixture.macMini}>
          {children}
        </ServerProviders>
      ),
    }),
    [fixture, look],
  );
}

// The Sessions list on the MacBook Pro's desktop App, holding a Connection to the Mac mini too (ADR-0022).
export function TwoServerSessionListPreview({
  fixture,
  view = defaultSessionsView,
  pairedPhone = false,
  look = noop,
  navigate,
}: {
  fixture: TwoServerFixture;
  view?: SessionsView;
  pairedPhone?: boolean;
  look?: (id: string) => void;
  navigate?: Navigate;
}): JSX.Element {
  const held = useHeldServers(fixture, look);

  const lookedAt = pairedPhone
    ? { ...macBookPro, serverDevice: false }
    : macBookPro;

  return (
    <ServersContext.Provider value={held.servers}>
      <ServerConnectionsContext.Provider value={held.connections}>
        <AnotherServerContext.Provider
          value={pairedPhone ? AnotherServer : held.anotherServer}
        >
          <ServerProviders server={lookedAt} fixture={fixture.macBookPro}>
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
              <StandaloneList view={view} />
            )}
          </ServerProviders>
        </AnotherServerContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}

function StandaloneList({ view }: { view: SessionsView }): JSX.Element {
  const serverFilter = useSessionsServerFilter();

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
