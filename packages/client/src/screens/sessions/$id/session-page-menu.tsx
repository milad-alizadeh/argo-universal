import { type ReactElement, useCallback, useMemo } from 'react';
import { ArchiveSessionAlert, RenameSessionDialog } from '#features/sessions';
import { leaveForSessions } from '#lib/product/navigation/navigation';
import {
  type ArchiveSession,
  type UnarchiveBanner,
  useArchiveSession,
  useUnarchiveBanner,
} from '../use-archive-session';
import {
  type RenamableSession,
  type RenameSession,
  useRenameSession,
} from '../use-rename-session';
import type { SessionDetailViewProps } from './session-detail-view';
import { type PageRename, useRenamedTitle } from './use-renamed-title';
import { type SessionHandoff, useSessionHandoff } from './use-session-handoff';

export interface SessionPageMenu {
  // The page's props, with Rename and Archive in the open Session's header menu.
  props: SessionDetailViewProps;
  // The rename and Handoff dialogs, and the phones' alert before archiving.
  dialogs: ReactElement;
}

// The one Session the page can rename: the open one, under its title.
const renamable = (
  sessionId: string,
  props: SessionDetailViewProps,
): RenamableSession[] =>
  props.state === 'open' ? [{ sessionId, title: props.header.title }] : [];

interface SessionActions {
  page: PageRename;
  rename: RenameSession;
  archive: ArchiveSession;
}

// The page under its renamed title, with Rename for it and Archive that leaves it.
function useSessionActions(
  sessionId: string,
  props: SessionDetailViewProps,
): SessionActions {
  const page = useRenamedTitle(props);

  return {
    page,
    rename: useRenameSession(renamable(sessionId, page.props), page.onRenamed),
    archive: useArchiveSession(leaveForSessions),
  };
}

// Rename and Archive from the header's menu, as the Session's row offers them. Archiving leaves the Session for the list.
export function useSessionPageMenu(
  sessionId: string,
  props: SessionDetailViewProps,
): SessionPageMenu {
  const { page, rename, archive } = useSessionActions(sessionId, props);
  const unarchive = useUnarchiveBanner(sessionId);
  const handoffs = useSessionHandoff(sessionId, props);
  const { onRename: renameSession } = rename;
  const { onArchive: archiveSession } = archive;

  const onRename = useCallback(
    (): void => renameSession(sessionId),
    [renameSession, sessionId],
  );

  const onArchive = useCallback(
    (): void => archiveSession(sessionId),
    [archiveSession, sessionId],
  );

  const held = page.props.state === 'open' ? page.props.header : undefined;

  // The header with the menu's handlers: the same object until the header or a handler changes, so a chunk of a streaming reply does not redraw what the Session claims in the Frame.
  const header = useMemo(
    () =>
      held?.menu && {
        ...held,
        menu: { ...held.menu, handoff: handoffs.menu, onRename, onArchive },
      },
    [held, handoffs.menu, onRename, onArchive],
  );

  return {
    props: handoffs.decorate(pageMenuProps(page.props, header, unarchive)),
    dialogs: sessionDialogs(rename, archive, handoffs),
  };
}

type OpenHeader = Extract<SessionDetailViewProps, { state: 'open' }>['header'];

function pageMenuProps(
  props: SessionDetailViewProps,
  header: OpenHeader | false | undefined,
  unarchive: UnarchiveBanner,
): SessionDetailViewProps {
  const opened =
    props.state === 'open' && header ? { ...props, header } : props;

  return opened.state === 'open' && opened.archived
    ? { ...opened, unarchive }
    : opened;
}

function sessionDialogs(
  rename: RenameSession,
  archive: ArchiveSession,
  handoff: SessionHandoff,
): ReactElement {
  return (
    <>
      <RenameSessionDialog {...rename.dialog} />
      <ArchiveSessionAlert {...archive.alert} />
      {handoff.dialog}
    </>
  );
}
