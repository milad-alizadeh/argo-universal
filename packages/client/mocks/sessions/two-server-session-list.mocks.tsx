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
import { ServerScopeProvider } from '#lib/product/server-scope';
import { LiveSessionList } from '../../src/screens/sessions/live-session-list';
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

export function twoServerFixture(): TwoServerFixture {
  const [project] = projectsList;

  if (!project) throw new Error('The fixture lists no Project');

  return {
    macBookPro: liveSessionListFixture(),
    macMini: liveSessionListFixture({
      sessions: { sessions: miniSessions, nextCursor: null },
      projects: [{ ...project, id: miniProjectId, name: 'argo-universal' }],
    }),
  };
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
        >
          <ServerScopeProvider server={server}>{children}</ServerScopeProvider>
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}

function useHeldServers(fixture: TwoServerFixture): {
  servers: React.ContextType<typeof ServersContext>;
  connections: React.ContextType<typeof ServerConnectionsContext>;
  anotherServer: (props: AnotherServerProps) => JSX.Element;
} {
  return useMemo(
    () => ({
      servers: {
        servers: [macBookPro, macMini],
        lookingAt: macBookPro.id,
        look: noop,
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
    [fixture],
  );
}

// The Sessions list on the MacBook Pro's desktop App, holding a Connection to the Mac mini too (ADR-0022).
export function TwoServerSessionListPreview({
  fixture,
  view = defaultSessionsView,
}: {
  fixture: TwoServerFixture;
  view?: SessionsView;
}): JSX.Element {
  const held = useHeldServers(fixture);

  return (
    <ServersContext.Provider value={held.servers}>
      <ServerConnectionsContext.Provider value={held.connections}>
        <AnotherServerContext.Provider value={held.anotherServer}>
          <ServerProviders server={macBookPro} fixture={fixture.macBookPro}>
            <LiveSessionList query="" onQueryChange={noop} view={view} />
          </ServerProviders>
        </AnotherServerContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}
