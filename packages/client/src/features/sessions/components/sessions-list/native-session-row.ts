import type { SessionInfo } from '@repo/contracts';
import type { SidebarRow } from '@repo/kit/native-sidebar';
import {
  sessionStatusDot,
  sessionStatusLabels,
} from '../../session-status-dot';
import { sessionTodoPie } from '../session-row/session-row-todos';
import { sessionAge } from './session-age';

// A row's status as a Session row draws it: its dot's tone and label, bold while Unread.
export const nativeRowStatus = (
  status: SessionInfo['status'],
  pie?: ReturnType<typeof sessionTodoPie>,
): Pick<SidebarRow, 'status' | 'emphasized'> => ({
  status: {
    tone: pie?.tone ?? sessionStatusDot(status).tone,
    label: sessionStatusLabels[status],
    ...(pie && {
      pie: {
        progress: pie.progress,
        pulse: pie.pulse,
        label: pie.accessibilityLabel,
      },
    }),
  },
  emphasized: status === 'unread',
});

export function nativeSessionRow(
  session: SessionInfo,
  depth?: number,
): SidebarRow {
  return {
    id: session.sessionId,
    title: session.title,
    icon: depth ? 'binoculars' : 'sessions',
    subtitle: sessionMetadata(session),
    depth,
    value: sessionAge(session, Date.now()),
    ...nativeRowStatus(session.status, sessionTodoPie(session)),
  };
}

function sessionMetadata(session: SessionInfo): string | undefined {
  const parts = [
    session.shells.running ? `${session.shells.running} Background Tasks` : '',
    session.subagents.running ? `${session.subagents.running} Agents` : '',
    session.archivedAt === null ? '' : 'Archived',
  ];

  return parts.filter(Boolean).join(' · ') || undefined;
}
