import type { SessionListOutput } from '@repo/contracts';
import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { useLocalSearchParams, usePathname } from 'expo-router';
import type { ReactElement } from 'react';
import { loadedAgents, useInstalledAgents } from '#features/agents';
import { type ClientError, useTRPC, useTRPCClient } from '#features/connection';
import { useProjectSchedules } from '#features/project-schedules';
import { useSessionListUpdates } from '#features/sessions';
import { sessionHref, useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { ScheduleDialog } from './schedule-dialog';
import { scheduleHref } from './schedule-href';
import {
  ScheduledListView,
  type ScheduledListViewProps,
} from './scheduled-list-view';
import { useScheduleManagement } from './scheduled-management';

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
  const schedules = useProjectSchedules(enabled);
  const agents = loadedAgents(useInstalledAgents());

  const tasks = useTaskSessions(enabled && Boolean(schedules.data?.length));

  const navigation = useScheduledNavigation();
  const selected = schedules.data?.find(({ id }) => id === selectedId);

  const management = useScheduleManagement((schedule) => {
    if (schedule.id === selectedId)
      navigation.onDeleteSelected(childId ?? schedule.sessionId);
  });

  return (
    <>
      <ScheduledListView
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
        onCreate={management.onCreate}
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
  ScheduledListViewProps,
  'onOpen' | 'onOpenStarted'
> & {
  onDeleteSelected: (sessionId: string) => void;
};

function useScheduledNavigation(): ScheduledNavigation {
  const navigate = useNavigate();
  const { id: serverId } = useServerScope();
  const client = useTRPCClient();

  return {
    onDeleteSelected: (sessionId) =>
      navigate(sessionHref(sessionId, serverId), { replace: true }),
    onOpen: (schedule) => navigate(scheduleHref(schedule)),
    onOpenStarted: (schedule, sessionId) => {
      navigate({
        pathname: '/scheduled/[id]',
        params: { id: schedule.id, childId: sessionId },
      });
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
      { taskSessions: 'tasks' },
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
): Parameters<typeof ScheduledListView>[0]['status'] {
  if (schedules.isError) return 'failed';

  if (schedules.isPending) return 'loading';

  return undefined;
}
