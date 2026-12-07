import { ScreenInlineTitleContext } from '@repo/kit/primitives/scaffolds/screen';
import { useCallback, type ReactElement } from 'react';
import { useLookAtForNavigation } from '#features/servers';
import type { SessionsViewState } from '#features/sessions';
import {
  newSessionHref,
  type Navigate,
} from '#lib/product/navigation/navigation';
import { LiveSessionList } from './live-session-list';
import { SessionsRootScreen } from './sessions-root-screen';
import { useSessionsServerFilter } from './use-sessions-server-filter';

export function SessionsSectionList({
  sessions,
  selectedSessionId,
  navigate,
}: {
  sessions: SessionsViewState;
  selectedSessionId?: string;
  navigate: Navigate;
}): ReactElement {
  const serverFilter = useSessionsServerFilter();
  const { selected } = serverFilter;
  const look = useLookAtForNavigation();

  const onNewSession = useCallback(
    () => look(selected, () => navigate(newSessionHref())),
    [selected, look, navigate],
  );

  // The Server tabs head the list under the title, so the title stays inline and never draws over them.
  return (
    <ScreenInlineTitleContext value={serverFilter.servers.length > 1}>
      <SessionsRootScreen {...sessions} onNewSession={onNewSession}>
        <LiveSessionList
          query={sessions.query}
          onQueryChange={sessions.onQueryChange}
          view={sessions.view}
          {...{ selectedSessionId, serverFilter, onNewSession }}
        />
      </SessionsRootScreen>
    </ScreenInlineTitleContext>
  );
}
