import type { SessionListOutput } from '@repo/contracts';
import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { useLocalSearchParams, usePathname } from 'expo-router';
import { type ReactElement, useMemo, useState } from 'react';
import { View } from 'react-native';
import { loadedAgents, useInstalledAgents } from '#features/agents';
import { type ClientError, useTRPC, useTRPCClient } from '#features/connection';
import { useProjectSchedules } from '#features/project-schedules';
import {
  useLookAtForNavigation,
  useOtherServers,
  useServerScopeComponent,
} from '#features/servers';
import { SessionsServerTabs, useSessionListUpdates } from '#features/sessions';
import { sessionHref, useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { useSessionsServerFilter } from '../sessions/use-sessions-server-filter';
import { ScheduleDialog } from './schedule-dialog';
import { scheduleHref } from './schedule-href';
import { ScheduledRows, type ScheduledRowsProps } from './scheduled-list-view';
import {
  type ScheduleOverlay,
  type ScheduleOverlayState,
  useScheduleManagement,
} from './scheduled-management';
import { ScheduledRootScreen } from './scheduled-root-screen';

const noop = (): void => {};

const tabPanel = (list: ReactElement): ReactElement => (
  <View role="tabpanel" className="flex-1">
    {list}
  </View>
);

// A Server the App lists but holds no Connection to.
const unavailable = (
  <ScheduledRows schedules={[]} status="unavailable" onOpen={noop} />
);

type ServerOverlay = { serverId: string; overlay: ScheduleOverlay };

// One Server's share of the one open overlay.
const overlayOn = (
  serverId: string,
  open: ServerOverlay | undefined,
  setOpen: (open: ServerOverlay | undefined) => void,
): ScheduleOverlayState => [
  open?.serverId === serverId ? open.overlay : undefined,
  (overlay) => setOpen(overlay && { serverId, overlay }),
];

export function ScheduledListScreen({
  selectedId,
  sessionId,
}: {
  selectedId?: string;
  sessionId?: string;
}): ReactElement {
  const path = usePathname();
  const enabled = path === '/scheduled' || path.startsWith('/scheduled/');
  const { childId } = useLocalSearchParams<{ childId?: string }>();

  return <ScheduledLists {...{ enabled, selectedId, childId, sessionId }} />;
}

export interface ScheduledListsProps {
  // False while the Scheduled section is not shown, so no Server is read.
  enabled: boolean;
  selectedId?: string;
  childId?: string;
  sessionId?: string;
}

/*
 * The Scheduled list: like Sessions, a tab for each Server the App holds, each tab listing that Server's own Schedules
 * over its own Connection, so the rail's count across Servers always has its rows somewhere to be seen.
 */
export function ScheduledLists({
  enabled,
  ...shown
}: ScheduledListsProps): ReactElement {
  const lookingAt = useServerScope().id;
  const others = useOtherServers();
  const ServerScope = useServerScopeComponent();
  const filter = useSessionsServerFilter('scheduledAttention');
  const [open, setOpen] = useState<ServerOverlay>();

  const connected = useMemo(
    () => new Set([lookingAt, ...others.map(({ id }) => id)]),
    [lookingAt, others],
  );

  const tabbed = filter.servers.length > 1;
  const selected = tabbed ? filter.selected : lookingAt;

  // Each Server's list reads and changes that Server, over its own Connection.
  const scene = (serverId: string): ReactElement => {
    const list = (
      <ServerSchedules
        enabled={enabled && selected === serverId}
        // Only the looked-at Server's list marks the page the Frame shows.
        {...(serverId === lookingAt ? shown : {})}
        overlay={overlayOn(serverId, open, setOpen)}
      />
    );

    return ServerScope ? (
      <ServerScope serverId={serverId}>{list}</ServerScope>
    ) : (
      list
    );
  };

  return (
    <ScheduledRootScreen
      onCreate={() => {
        // A Server with no Connection cannot save one, so its tab hands New Schedule to the looked-at Server.
        const serverId = connected.has(selected) ? selected : lookingAt;

        if (tabbed) filter.select(serverId);
        setOpen({ serverId, overlay: { type: 'create' } });
      }}
    >
      {tabbed ? (
        <SessionsServerTabs
          {...filter}
          renderServer={(serverId) =>
            tabPanel(connected.has(serverId) ? scene(serverId) : unavailable)
          }
        />
      ) : (
        scene(lookingAt)
      )}
    </ScheduledRootScreen>
  );
}

// One Server's Schedules and the Sessions they started, with the dialogs that change them, all on that Server.
function ServerSchedules({
  enabled,
  selectedId,
  childId,
  sessionId,
  overlay,
}: ScheduledListsProps & { overlay: ScheduleOverlayState }): ReactElement {
  const schedules = useProjectSchedules(enabled);
  const agents = loadedAgents(useInstalledAgents());

  const tasks = useTaskSessions(enabled && Boolean(schedules.data?.length));

  const navigation = useScheduledNavigation();
  const selected = schedules.data?.find(({ id }) => id === selectedId);

  const management = useScheduleManagement(overlay, (schedule) => {
    if (schedule.id === selectedId)
      navigation.onDeleteSelected(childId ?? schedule.sessionId);
  });

  return (
    <>
      <ScheduledRows
        schedules={schedules.data ?? []}
        selectedId={childId ? undefined : selectedId}
        selectedChildId={childId}
        taskSessions={tasks.data?.pages.flatMap(({ sessions }) => sessions)}
        agents={agents}
        onOpenStarted={navigation.onOpenStarted}
        onEndReached={() => {
          if (tasks.hasNextPage && !tasks.isFetchingNextPage)
            void tasks.fetchNextPage();
        }}
        status={listStatus(schedules)}
        onAction={management.onAction}
        onOpen={navigation.onOpen}
      />
      <ScheduleDialog
        context={selected}
        sessionId={sessionId}
        management={management}
      />
    </>
  );
}

type ScheduledNavigation = Pick<
  ScheduledRowsProps,
  'onOpen' | 'onOpenStarted'
> & {
  onDeleteSelected: (sessionId: string) => void;
};

// Opening a row from another Server's tab looks at that Server first, as a Sessions row does.
function useScheduledNavigation(): ScheduledNavigation {
  const navigate = useNavigate();
  const look = useLookAtForNavigation();
  const { id: serverId } = useServerScope();
  const client = useTRPCClient();

  return {
    onDeleteSelected: (sessionId) =>
      navigate(sessionHref(sessionId, serverId), { replace: true }),
    onOpen: (schedule) =>
      look(serverId, () => navigate(scheduleHref(schedule))),
    onOpenStarted: (schedule, sessionId) => {
      look(serverId, () =>
        navigate({
          pathname: '/scheduled/[id]',
          params: { id: schedule.id, childId: sessionId },
        }),
      );
      void client.session.open.mutate({ sessionId }).catch(() => {});
    },
  };
}

type TaskSessions = UseInfiniteQueryResult<
  InfiniteData<SessionListOutput, string | null>,
  ClientError
>;

function useTaskSessions(enabled: boolean): TaskSessions {
  const list = useTRPC().session.list;

  const tasks = useInfiniteQuery(
    list.infiniteQueryOptions(
      { taskSessions: 'tasks', archived: 'all' },
      {
        enabled,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
      },
    ),
  );

  // Live updates start once the list holds rows, from the Device or the Server, for them to land on.
  useSessionListUpdates(enabled && !tasks.isPending);

  return tasks;
}

function listStatus(
  schedules: ReturnType<typeof useProjectSchedules>,
): ScheduledRowsProps['status'] {
  if (schedules.isError) return 'failed';

  if (schedules.isPending) return 'loading';

  return undefined;
}
