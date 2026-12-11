import { usePathname } from 'expo-router';
import { useState } from 'react';
import type { SectionList, SectionLists } from '#features/frame';
import {
  type SessionsViewState,
  useSessionsViewState,
} from '#features/sessions';
import {
  type FirstPage,
  type Navigate,
  useNavigate,
} from '#lib/product/navigation/navigation';
import { newSessionId } from '../lib/product/navigation/new-session';
import { ScheduledListScreen } from './scheduled/scheduled-list-screen';
import { SessionsSectionList } from './sessions/sessions-section-list';
import {
  SettingsListScreen,
  type SettingsListScreenProps,
} from './settings/settings-list-screen';

// The Session a path shows, which the sidebar marks; New Session is none.
function shownSessionId(path: string): string | undefined {
  const [section, id] = path.split('/').filter(Boolean);

  return section === 'sessions' && id !== newSessionId ? id : undefined;
}

// `/sessions`: the Sessions the filter shows; with the list beside the pages, the root shows no Session until one is picked.
function sessionsList(
  sessions: SessionsViewState,
  path: string,
  navigate: Navigate,
): SectionList {
  const list = (
    <SessionsSectionList
      {...{ sessions, navigate }}
      selectedSessionId={shownSessionId(path)}
    />
  );

  return { list, emptyPage: noSessionShown };
}

const noSessionShown = {
  title: 'Select a Session',
  description: 'Choose a Session from the list.',
};

const settingsFirstPage: FirstPage = { page: 'accounts/index' };

// `/settings`: the Settings pages the search narrows; with the list beside the pages, the root opens Accounts.
function settingsList(search: SettingsListScreenProps): SectionList {
  return {
    list: <SettingsListScreen {...search} />,
    useFirstPage: () => settingsFirstPage,
  };
}

/*
 * Each section's list under its Screen, which declares the header, with the Sessions view and the Settings search held
 * once for the Frame: the sidebar's list and a narrow root's list are the same element, so a width change keeps them.
 */
export function useSectionLists(backdropPath?: string): SectionLists {
  const currentPath = usePathname();
  const path = backdropPath ?? currentPath;
  const navigate = useNavigate();
  const sessionId = shownSessionId(path);
  const [scheduleSessionId, setScheduleSessionId] = useState(sessionId);
  const sessions = useSessionsViewState();
  const [query, onQueryChange] = useState('');

  // Scheduled keeps the Session the person opened on this Server, even after navigating away.
  if (sessionId && sessionId !== scheduleSessionId)
    setScheduleSessionId(sessionId);

  return {
    sessions: sessionsList(sessions, path, navigate),
    scheduled: {
      list: (
        <ScheduledListScreen
          selectedId={shownScheduleId(path)}
          sessionId={scheduleSessionId}
        />
      ),
      emptyPage: {
        title: 'Select a Schedule',
        description: 'Choose a Schedule from the list.',
      },
    },
    settings: settingsList({ query, onQueryChange }),
  };
}

function shownScheduleId(path: string): string | undefined {
  const [section, id] = path.split('/').filter(Boolean);

  return section === 'scheduled' ? id : undefined;
}
