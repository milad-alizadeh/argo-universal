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
import { defaultSessionsView } from '#features/sessions';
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

// The Mac mini's own Project and Session, active a minute after every Session on the MacBook Pro.
export const miniSession: SessionInfo = {
  ...sessionRows.needsInput,
  sessionId: 'mini:voice-accent',
  projectId: 'mini-project',
  title: 'Research · GPT-Live voice accent',
  activityAt:
    Math.max(...activeSessions.sessions.map((s) => s.activityAt)) + 60_000,
};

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
      sessions: { sessions: [miniSession], nextCursor: null },
      projects: [{ ...project, id: 'mini-project', name: 'argo-universal' }],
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
}: {
  fixture: TwoServerFixture;
}): JSX.Element {
  const held = useHeldServers(fixture);

  return (
    <ServersContext.Provider value={held.servers}>
      <ServerConnectionsContext.Provider value={held.connections}>
        <AnotherServerContext.Provider value={held.anotherServer}>
          <ServerProviders server={macBookPro} fixture={fixture.macBookPro}>
            <LiveSessionList
              query=""
              onQueryChange={noop}
              view={defaultSessionsView}
            />
          </ServerProviders>
        </AnotherServerContext.Provider>
      </ServerConnectionsContext.Provider>
    </ServersContext.Provider>
  );
}
