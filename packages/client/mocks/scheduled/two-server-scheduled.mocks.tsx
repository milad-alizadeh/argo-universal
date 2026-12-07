import { projectsList } from '@repo/mocks/app';
import { QueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';
import { firstSchedule } from '../../src/screens/scheduled/scheduled-fixtures';
import { ScheduledLists } from '../../src/screens/scheduled/scheduled-list-screen';
import { liveSessionListFixture } from '../sessions/live-session-list.mocks';
import {
  HeldServers,
  miniProjectId,
  type TwoServerFixture,
} from '../sessions/two-server-session-list.mocks';

const noop = (): void => {};

// The MacBook Pro has no Schedules; the Mac mini has one, as when the rail counts a Schedule on the other Server.
export function twoServerScheduleFixture(): TwoServerFixture {
  const [project] = projectsList;

  if (!project) throw new Error('The fixture lists no Project');

  const queryClient = new QueryClient();
  const empty = { sessions: [], nextCursor: null };

  return {
    macBookPro: liveSessionListFixture(
      { projects: [project], sessions: empty, schedules: [] },
      'macbook-pro',
      queryClient,
    ),
    macMini: liveSessionListFixture(
      {
        projects: [{ ...project, id: miniProjectId }],
        sessions: empty,
        schedules: [{ ...firstSchedule, projectId: miniProjectId }],
      },
      'mac-mini',
      queryClient,
    ),
  };
}

// The Scheduled list on the MacBook Pro's desktop App, holding a Connection to the Mac mini too.
export function TwoServerScheduledPreview({
  fixture,
}: {
  fixture: TwoServerFixture;
}): JSX.Element {
  return (
    <HeldServers
      fixture={fixture}
      look={noop}
      pairedPhone={false}
      pairedServerName="Mac mini"
    >
      <ScheduledLists enabled />
    </HeldServers>
  );
}
