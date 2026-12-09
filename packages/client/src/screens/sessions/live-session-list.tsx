import type * as React from 'react';
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import {
  MiniConversationBand,
  useListedConversation,
} from '#features/conversation';
import { useOpenPluginPage } from '#features/plugins';
import {
  useServerScopeComponent,
  useLookAtForNavigation,
  useOtherServers,
} from '#features/servers';
import {
  serverListKey,
  type SessionRowCall,
  type SessionsServerFilter,
  SessionsServerTabs,
  type SessionsView,
} from '#features/sessions';
import {
  newSessionHref,
  projectHref,
  sessionHref,
} from '#lib/product/navigation/navigation';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { useServerScope } from '#lib/product/server-scope';
import { conversationPartOff } from '../../lib/conversation-isolate';
import type { ServerSessions } from './server-sessions';
import { ServerSessionsSource } from './server-sessions-source';
import {
  SessionListView,
  type SessionListViewProps,
} from './session-list-view';
import { type MergedSessions, useMergedSessions } from './use-merged-sessions';
import { useSessionsLogoMotion } from './use-sessions-logo-motion';

export interface LiveSessionListProps {
  query: string;
  onQueryChange: (query: string) => void;
  // How the list orders, groups, filters and lays out its rows.
  view: SessionsView;
  serverFilter?: SessionsServerFilter;
  onNewSession: () => void;
  // The open Session, which the wide sidebar marks.
  selectedSessionId?: string;
}

function useSessionsNavigation({
  serverOf,
  originalIdOf,
  projectOf,
}: Pick<MergedSessions, 'serverOf' | 'originalIdOf' | 'projectOf'>): Pick<
  SessionListViewProps,
  'onSelect' | 'onNewSessionInProject' | 'onProjectSettings'
> {
  const navigate = useNavigateFromShown();
  const look = useLookAtForNavigation();
  const { id: serverId } = useServerScope();
  const latest = useRef({ serverOf, originalIdOf, projectOf });

  useLayoutEffect(() => {
    latest.current = { serverOf, originalIdOf, projectOf };
  });

  // Each keeps one identity, so a row redraws only when its own Session changes.
  return useMemo(
    () => ({
      onSelect: (id) => {
        const server = latest.current.serverOf(id);
        const sessionId = latest.current.originalIdOf(id);

        if (!sessionId) return;

        // Selecting a row explicitly opens the Session and starts opted-in Runs, on the Server it runs on.
        server?.onOpen(sessionId);

        navigate(sessionHref(sessionId, server?.serverId ?? serverId));
      },
      onNewSessionInProject: (key) => {
        const project = latest.current.projectOf(key);

        if (!project) return;

        look(project.serverId, () =>
          navigate(newSessionHref(project.projectId)),
        );
      },
      onProjectSettings: (name, key) => {
        const project = latest.current.projectOf(key);

        if (!project) return;

        look(project.serverId, () => navigate(projectHref(name)));
      },
    }),
    [navigate, look, serverId],
  );
}

function useRowCall(
  motion: SharedValue<boolean> | undefined,
): SessionRowCall | null {
  const call = useListedConversation();
  const { id: serverId } = useServerScope();

  return useMemo(() => {
    if (!call) return null;

    const { band, sessionId, startedAt } = call;
    // The row's waveform and its ticking duration. Off, the row still marks the call, and neither runs.
    const rowOff = conversationPartOff('row');

    return {
      sessionId: serverListKey(serverId, sessionId),
      startedAt: rowOff ? null : startedAt,
      muted: band.call.microphoneMuted,
      indicator: rowOff ? undefined : (
        <MiniConversationBand {...band} motion={motion} />
      ),
    };
  }, [call, serverId, motion]);
}

// The running logos and the Conversation's waveform hold still together while the Session screen covers the list.
function useCoveredListMotion(): Pick<
  SessionListViewProps,
  'call' | 'logoMotion'
> {
  const logoMotion = useSessionsLogoMotion();

  return { call: useRowCall(logoMotion), logoMotion };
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

const noServers: readonly ServerSessions[] = [];

function useSessionsViewProps(
  props: LiveSessionListProps,
  servers: readonly ServerSessions[],
  selected: string | undefined,
): SessionListViewProps {
  const own =
    selected === undefined
      ? undefined
      : servers.find(({ serverId }) => serverId === selected);

  // A Server's tab keeps its list while another Server's Sessions change.
  const ownList = useMemo(() => (own ? [own] : noServers), [own]);

  const filtered = selected === undefined ? servers : ownList;

  // Hidden tabs can still receive Session updates and report new viewable rows.
  const reportsRows =
    selected === undefined || props.serverFilter?.selected === selected;

  const merged = useMergedSessions(filtered, servers, reportsRows);
  const { plugins, serverOf, originalIdOf, projectOf, ...list } = merged;
  const { id: serverId } = useServerScope();

  const selectedSessionId =
    props.selectedSessionId && serverListKey(serverId, props.selectedSessionId);

  const openPage = useOpenPluginPage();

  return {
    ...props,
    ...list,
    selectedSessionId,
    plugins: useMemo(() => ({ ...plugins, openPage }), [plugins, openPage]),
    ...useCoveredListMotion(),
    ...useSessionsNavigation({ serverOf, originalIdOf, projectOf }),
  };
}

function ServerSessionsScene({
  props,
  servers,
  selected,
  unavailable,
}: {
  props: LiveSessionListProps;
  servers: readonly ServerSessions[];
  selected: string | undefined;
  unavailable?: boolean;
}): React.JSX.Element {
  const listView = useSessionsViewProps(props, servers, selected);

  return (
    <SessionListView
      {...listView}
      serverUnavailable={unavailable}
      loadState={unavailable ? 'ready' : listView.loadState}
    />
  );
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
  const ServerScope = useServerScopeComponent();

  const order = useMemo(
    () => [...new Set([lookingAt, ...others.map(({ id }) => id)])],
    [lookingAt, others],
  );

  const { servers, onSessions, onGone } = useServerSessionsBySource(order);

  const sources = useMemo(
    () => ({
      search: { view: props.view, query: props.query },
      onSessions,
      onGone,
    }),
    [props.view, props.query, onSessions, onGone],
  );

  const filter = props.serverFilter;

  return (
    <>
      {/* Keep the list pane before the Server sources that mount alert anchors on iOS. */}
      {filter && filter.servers.length > 1 ? (
        <SessionsServerTabs
          {...filter}
          renderServer={(selected) => (
            <View role="tabpanel" className="flex-1">
              <ServerSessionsScene
                {...{ props, servers, selected }}
                unavailable={!order.includes(selected)}
              />
            </View>
          )}
        />
      ) : (
        <ServerSessionsScene {...{ props, servers }} selected={undefined} />
      )}
      {ServerScope ? (
        [...order].sort().map((id) => (
          <ServerScope key={id} serverId={id}>
            <ServerSessionsSource serverId={id} {...sources} />
          </ServerScope>
        ))
      ) : (
        <ServerSessionsSource serverId={lookingAt} {...sources} />
      )}
    </>
  );
});
