import type { SessionInfo } from '@repo/contracts';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import type * as React from 'react';
import { sessionStatusDot } from '../../session-status-dot';
import { type SessionWork, sessionTodoPie } from './session-row-todos';

function statusDot(status: SessionInfo['status']): React.JSX.Element {
  return <StatusDot {...sessionStatusDot(status)} testID="session-status" />;
}

// The dot that ends a row while its Session is not idle; nothing when idle, so no empty lane holds the row's end. The row's label names the status.
export function rowStatusDot(status: SessionInfo['status']): React.ReactNode {
  return status === 'idle' ? undefined : statusDot(status);
}

// The progress pie in the status dot's place while the Session has plan steps left, on every platform and in either layout.
function todoPie(session: SessionWork): React.ReactNode {
  const pie = sessionTodoPie(session);

  return pie && <StatusDot {...pie} testID="session-status" />;
}

// A row's status: its progress pie, else its dot.
export function rowStatus(session: SessionWork): React.ReactNode {
  return todoPie(session) ?? rowStatusDot(session.status);
}

// Paper "SessionsList" Compact: a sidebar row ends every row on its status, an idle Session's dot muted.
export function compactStatus(
  session: SessionWork,
  sidebar: boolean,
): React.ReactNode {
  if (!sidebar) return rowStatus(session);

  return todoPie(session) ?? statusDot(session.status);
}
