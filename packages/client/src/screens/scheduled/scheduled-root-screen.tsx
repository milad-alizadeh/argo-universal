import { NativeSidebarHeader } from '@repo/kit/native-sidebar';
import { Action } from '@repo/kit/primitives/actions/action';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import { use, type ReactElement, type ReactNode } from 'react';

// Unavailable: the Server the list belongs to has no Connection.
export type ScheduledListStatus = 'loading' | 'failed' | 'unavailable';

// The Scheduled heading with New Schedule, over one Server's rows or a tab for each Server.
export function ScheduledRootScreen({
  onCreate,
  children,
}: {
  onCreate: () => void;
  children: ReactNode;
}): ReactElement {
  const header = use(NativeSidebarHeader);

  if (header)
    return (
      <>
        {header({
          actions: [
            { title: 'New Schedule', icon: 'new-session', onPress: onCreate },
          ],
        })}
        {children}
      </>
    );

  return (
    <Screen
      title="Scheduled"
      primaryAction={
        <Action label="New Schedule" icon="new-session" onPress={onCreate} />
      }
    >
      {children}
    </Screen>
  );
}

export function ScheduledEmptyState({
  status,
}: {
  status?: ScheduledListStatus;
}): ReactElement {
  if (status === 'unavailable')
    return <EmptyState icon="computer" title="Server unavailable" />;

  return <EmptyState title={emptyTitle(status)} />;
}

function emptyTitle(status: ScheduledListStatus | undefined): string {
  if (status === 'loading') return 'Loading Schedules';

  if (status === 'failed') return 'Could not load Schedules';

  return 'No Schedules';
}
