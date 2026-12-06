import type { SessionSnapshot } from '@repo/contracts';
import type {
  SessionHeaderProps,
  SessionHeaderStatus,
} from '#features/sessions';

const headerStatus = {
  running: 'running',
  requires_action: 'needs_input',
  idle: 'idle',
} satisfies Record<SessionSnapshot['state'], SessionHeaderStatus>;

// What of the Session its header draws.
export interface HeaderSource {
  sessionId: string;
  title: string;
  state: SessionSnapshot['state'];
  startedAt: number | null;
  archived: boolean;
}

// The menu's Rename and Archive come from the page, which also draws the dialogs they open.
export const sessionHeaderProps = ({
  sessionId,
  title,
  state,
  startedAt,
  archived,
}: HeaderSource): SessionHeaderProps => ({
  sessionId,
  title,
  status: headerStatus[state],
  startedAt,
  menu: { archived, status: headerStatus[state] },
});
