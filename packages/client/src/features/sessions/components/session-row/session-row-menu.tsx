import { Action } from '@repo/kit/primitives/actions/action';
import type { ListItemProps } from '@repo/kit/primitives/lists/list-item';
import { sessionHref } from '#lib/product/navigation/navigation';
import { sessionActions, type SessionMenu } from '../session-actions';
import type { SessionRowProps } from './session-row-props';

type SessionRowMenu = Pick<ListItemProps, 'actions' | 'contextMenu'>;

// A right-click opens Rename and Archive at the pointer, and a double-click renames. An archived Session offers Unarchive only, and a double-click does nothing. A phone's long press opens the same menu under the Session's title; iOS previews the Session above it.
export function sessionRowMenu(
  props: SessionRowProps,
  serverId: string,
): SessionRowMenu {
  const actions = sessionActions(sessionMenu(props), { shortcuts: true });

  if (actions.length === 0) return {};

  const { listedServerId, originalSessionId, sessionId } = props.session;

  return {
    // Rename, then Archive, in one Section: no separator between them, as in the header's menu.
    actions: <Action.Section>{actions}</Action.Section>,
    contextMenu: {
      title: props.session.title,
      preview:
        !listedServerId || listedServerId === serverId
          ? sessionHref(originalSessionId ?? sessionId, serverId)
          : undefined,
      onDoubleClick:
        props.session.archivedAt === null ? renameSession(props) : undefined,
    },
  };
}

const renameSession = (props: SessionRowProps): (() => void) | undefined =>
  props.onRename && ((): void => props.onRename?.(props.session.sessionId));

const archiveSession = (props: SessionRowProps): (() => void) | undefined =>
  props.onArchive && ((): void => props.onArchive?.(props.session.sessionId));

const unarchiveSession = (props: SessionRowProps): (() => void) | undefined =>
  props.onUnarchive &&
  ((): void => props.onUnarchive?.(props.session.sessionId));

const sessionMenu = (props: SessionRowProps): SessionMenu => ({
  archived: props.session.archivedAt !== null,
  status: props.session.status,
  onRename: renameSession(props),
  onArchive: archiveSession(props),
  onUnarchive:
    props.session.archivedAt === null ? undefined : unarchiveSession(props),
});
