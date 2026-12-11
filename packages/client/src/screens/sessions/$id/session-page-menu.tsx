import { errorToast } from '@repo/kit/error-toast';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { type ReactElement, useCallback, useMemo } from 'react';
import { useTRPC } from '#features/connection';
import {
  ArchiveSessionAlert,
  RenameSessionDialog,
  type SessionMenu,
} from '#features/sessions';
import {
  leaveForSessions,
  sessionHref,
} from '#lib/product/navigation/navigation';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { useServerScope } from '#lib/product/server-scope';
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

export interface SessionPageMenu {
  // The page's props, with Rename and Archive in the open Session's header menu.
  props: SessionDetailViewProps;
  // The rename dialog, and the phones' alert before archiving.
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
  const handoff = useHandoff(sessionId);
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
        menu: { ...held.menu, handoff, onRename, onArchive },
      },
    [held, handoff, onRename, onArchive],
  );

  return {
    props: pageMenuProps(page.props, header, unarchive),
    dialogs: sessionDialogs(rename, archive),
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

function useHandoff(sessionId: string): NonNullable<SessionMenu['handoff']> {
  const trpc = useTRPC();
  const navigate = useNavigateFromShown();
  const { id: serverId } = useServerScope();

  // Taken apart so the handoff stays the same between renders: a mutation's result is a new object each time, while `mutate` is not.
  const { mutate, isPending } = useMutation(
    trpc.session.handoff.mutationOptions({
      onSuccess: (next) => navigate(sessionHref(next.sessionId, serverId)),
      onError: (error) => {
        const toast = errorToast('Handoff failed', error);

        if (toast) showToast({ ...toast, tone: 'danger' });
      },
    }),
  );

  return {
    pending: isPending,
    onPress: () => mutate({ sessionId }),
  };
}

function sessionDialogs(
  rename: RenameSession,
  archive: ArchiveSession,
): ReactElement {
  return (
    <>
      <RenameSessionDialog {...rename.dialog} />
      <ArchiveSessionAlert {...archive.alert} />
    </>
  );
}
