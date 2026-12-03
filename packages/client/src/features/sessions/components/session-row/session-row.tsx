import {
  ListItem,
  type ListItemProps,
} from '@repo/kit/primitives/lists/list-item';
import { memo } from 'react';
import { useServerScope } from '#lib/product/server-scope';
import {
  type CalledRowProps,
  useSessionRowCall,
  withCallLabel,
} from './session-row-call';
import { rowEnds } from './session-row-ends';
import { SessionMark } from './session-row-mark';
import { sessionRowMenu } from './session-row-menu';
import { sessionMetaLine } from './session-row-meta-line';
import { type SessionRowProps, sessionRowLabel } from './session-row-props';
import { sidebarDrawing, useSidebarRows } from './session-row-sidebar';

export type { SessionRowProps } from './session-row-props';

type RowIdentity = Pick<
  ListItemProps,
  'title' | 'accessibilityLabel' | 'onPress' | 'selected' | 'finished'
>;

type CalledRow = SessionRowProps & CalledRowProps;

function rowIdentity(props: CalledRow): RowIdentity {
  return {
    title: props.session.title,
    accessibilityLabel: withCallLabel(
      sessionRowLabel(props.session),
      props.call,
    ),
    onPress: () => props.onSelect(props.session.sessionId),
    selected: props.selected,
    finished: props.session.archivedAt !== null,
  };
}

export const SessionRow = memo(function SessionRow(row: SessionRowProps) {
  const call = useSessionRowCall(row.session.sessionId);
  const props = { ...row, call };
  const sidebar = useSidebarRows();
  const { id: serverId } = useServerScope();

  return (
    <ListItem
      {...rowIdentity(props)}
      {...sessionRowMenu(props, serverId)}
      {...sidebarDrawing(props.session.status, sidebar)}
      leading={<SessionMark {...props} />}
      {...rowEnds(props, sidebar)}
      metaAccessories={sessionMetaLine(props, sidebar)}
    />
  );
});
