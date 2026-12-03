import type * as React from 'react';
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  MiniConversationBand,
  useListedConversation,
} from '#features/conversation';
import { useOpenPluginPage } from '#features/plugins';
import {
  useAnotherServer,
  useLookAt,
  useOtherServers,
} from '#features/servers';
import { type SessionRowCall, type SessionsView } from '#features/sessions';
import {
  newSessionHref,
  projectHref,
  sessionHref,
} from '#lib/product/navigation/navigation';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { useServerScope } from '#lib/product/server-scope';
import type { ServerSessions } from './server-sessions';
import { ServerSessionsSource } from './server-sessions-source';
import {
  SessionListView,
  type SessionListViewProps,
} from './session-list-view';
import { type MergedSessions, useMergedSessions } from './use-merged-sessions';

export interface LiveSessionListProps {
  query: string;
  onQueryChange: (query: string) => void;
  // How the list orders, groups, filters and lays out its rows.
  view: SessionsView;
  // The open Session, which the wide sidebar marks.
  selectedSessionId?: string;
}

function useSessionsNavigation(
  serverOf: MergedSessions['serverOf'],
): Pick<
  SessionListViewProps,
  'onSelect' | 'onNewSession' | 'onNewSessionInProject' | 'onProjectSettings'
> {
  const navigate = useNavigateFromShown();
  const lookingAt = useServerScope().id;
  const look = useLookAt();
  const latest = useRef(serverOf);

  useLayoutEffect(() => {
    latest.current = serverOf;
  });

  // Each keeps one identity, so a row redraws only when its own Session changes.
  return useMemo(
    () => ({
      onSelect: (id) => {
        const server = latest.current(id);

        // Selecting a row explicitly opens the Session and starts opted-in Runs, on the Server it runs on.
        server?.onOpen(id);

        // A Session on another Server opens with the App looking at that Server, which its screens read.
        if (server && server.serverId !== lookingAt) look(server.serverId);

        navigate(sessionHref(id));
      },
      onNewSession: () => navigate(newSessionHref()),
      onNewSessionInProject: (projectId) => navigate(newSessionHref(projectId)),
      onProjectSettings: (name) => navigate(projectHref(name)),
    }),
    [navigate, lookingAt, look],
  );
}

function useRowCall(): SessionRowCall | null {
  const call = useListedConversation();

  return useMemo(() => {
    if (!call) return null;

    const { band, sessionId, startedAt } = call;

    return {
      sessionId,
      startedAt,
      muted: band.call.microphoneMuted,
      indicator: <MiniConversationBand {...band} />,
    };
  }, [call]);
}

interface ServerSessionsSources {
  servers: readonly ServerSessions[];
  onSessions: (sessions: ServerSessions) => void;
  onGone: (serverId: string) => void;
}

// Each Server's Sessions as its source last told them, in the App's order of Servers with the looked-at one first.
function useServerSessionsBySource(
  order: readonly string[],
): ServerSessionsSources {
  const [byServer, setByServer] = useState<ReadonlyMap<string, ServerSessions>>(
    new Map(),
  );

  const onSessions = useCallback((sessions: ServerSessions) => {
    setByServer((held) => new Map(held).set(sessions.serverId, sessions));
  }, []);

  const onGone = useCallback((serverId: string) => {
    setByServer((held) => {
      const next = new Map(held);

      next.delete(serverId);

      return next;
    });
  }, []);

  const servers = useMemo(
    () =>
      order.flatMap((serverId) => {
        const sessions = byServer.get(serverId);

        return sessions ? [sessions] : [];
      }),
    [order, byServer],
  );

  return { servers, onSessions, onGone };
}

function useSessionsViewProps(
  props: LiveSessionListProps,
  servers: readonly ServerSessions[],
): SessionListViewProps {
  const { serverOf, plugins, ...list } = useMergedSessions(servers);
  const openPage = useOpenPluginPage();

  return {
    ...props,
    ...list,
    plugins: useMemo(() => ({ ...plugins, openPage }), [plugins, openPage]),
    call: useRowCall(),
    ...useSessionsNavigation(serverOf),
  };
}

/*
 * The Sessions list: every Server's Sessions in one list (ADR-0022), each Server read by a source of its own over its
 * own Connection, passed to the view as props. Each source draws the dialog that renames, and the phones' alert
 * before archiving, a Session on its Server.
 */
export const LiveSessionList = memo(function LiveSessionList(
  props: LiveSessionListProps,
): React.JSX.Element {
  const lookingAt = useServerScope().id;
  const others = useOtherServers();
  const AnotherServer = useAnotherServer();

  const order = useMemo(
    () => [lookingAt, ...others.map(({ id }) => id)],
    [lookingAt, others],
  );

  const { servers, onSessions, onGone } = useServerSessionsBySource(order);

  const search = useMemo(
    () => ({ view: props.view, query: props.query }),
    [props.view, props.query],
  );

  const sources = { search, onSessions, onGone };

  const listView = useSessionsViewProps(props, servers);

  return (
    <>
      <ServerSessionsSource serverId={lookingAt} {...sources} />
      {AnotherServer &&
        others.map(({ id }) => (
          <AnotherServer key={id} serverId={id}>
            <ServerSessionsSource serverId={id} {...sources} />
          </AnotherServer>
        ))}
      <SessionListView {...listView} />
    </>
  );
});
