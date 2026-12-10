import type { ConnectionState } from '#features/connection';
import type { AgentAccessLoad } from './agent-access-detail-view';

export interface AccessQuery {
  data?: { enabled: boolean };
  isError: boolean;
  refetch: () => void;
}

function connectedState(query: AccessQuery): AgentAccessLoad {
  if (query.data) return { status: 'loaded', enabled: query.data.enabled };

  return { status: query.isError ? 'error' : 'loading' };
}

// A Connection resuming after a background close keeps the last loaded setting on screen.
export function agentAccessLoadState(
  connection: ConnectionState,
  query: AccessQuery,
): AgentAccessLoad {
  if (connection !== 'open' && connection !== 'resuming')
    return { status: 'disconnected' };

  return connectedState(query);
}
