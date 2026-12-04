import { useCallback, type ReactElement } from 'react';
import { useLookAtForNavigation } from '#features/servers';
import type { SessionsViewState } from '#features/sessions';
import {
  newSessionHref,
  type Navigate,
} from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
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
  const lookingAt = useServerScope().id;
  const look = useLookAtForNavigation();

  const onNewSession = useCallback(() => {
    if (selected !== null && selected !== lookingAt) look(selected);
    navigate(newSessionHref());
  }, [selected, lookingAt, look, navigate]);

  return (
    <SessionsRootScreen {...sessions} onNewSession={onNewSession}>
      <LiveSessionList
        query={sessions.query}
        onQueryChange={sessions.onQueryChange}
        view={sessions.view}
        {...{ selectedSessionId, serverFilter, onNewSession }}
      />
    </SessionsRootScreen>
  );
}
