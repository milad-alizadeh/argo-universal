import type * as React from 'react';
import {
  type InstalledAgents,
  useAgentAccount,
  useAgentEnvironmentChange,
  useInstalledAgents,
} from '#features/agents';
import { useSessionAuth } from '#features/sessions';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import type { AgentAccountPanel } from './agent-account-sections';
import {
  type AgentDetailViewProps,
  type AgentLoad,
  AgentDetailView,
} from './agent-detail-view';

export interface AgentDetailScreenProps {
  agentId: string;
}

type Found = { load: AgentLoad; name?: string };

// A failed load keeps the loading row: the Agents page says why, and the query retries when the Connection reopens.
function toAgentLoad(installed: InstalledAgents, agentId: string): Found {
  if (installed.status !== 'loaded') return { load: { status: 'loading' } };

  const agent = installed.agents.find(({ id }) => id === agentId);

  return agent
    ? { load: { status: 'loaded', env: agent.env }, name: agent.name }
    : { load: { status: 'missing' } };
}

// A signed-out Agent offers its sign-in here, with no Session or Project: an empty `projectId`.
function useAccountPanel(
  agentId: string | undefined,
  agentName: string,
): AgentAccountPanel | undefined {
  const { account, reread, signOut } = useAgentAccount(agentId);
  const { name: serverName } = useServerScope();
  const signedOut = account?.state === 'unauthenticated';

  const auth = useSessionAuth({
    subject: agentId ? { agent: agentId, projectId: '', agentName } : undefined,
    active: signedOut,
    onSignedIn: reread,
  });

  return (
    account && {
      account,
      serverName,
      signIn: signedOut ? auth.callout : undefined,
      signInTerminal: signedOut ? auth.terminal : undefined,
      onSignOut: signOut,
      onAskSignOut: reread,
    }
  );
}

function useAgentDetail(agentId: string): AgentDetailViewProps {
  const navigate = useNavigate();
  const { load, name } = toAgentLoad(useInstalledAgents(), agentId);
  const change = useAgentEnvironmentChange();

  const account = useAccountPanel(
    load.status === 'loaded' ? agentId : undefined,
    name ?? agentId,
  );

  return {
    title: name ?? agentId,
    agent: load,
    account,
    onEnvironmentChange: (env) => change(agentId, env),
    onBack: () => navigate('/settings/agents'),
  };
}

export function AgentDetailScreen({
  agentId,
}: AgentDetailScreenProps): React.JSX.Element {
  const props = useAgentDetail(agentId);

  return <AgentDetailView {...props} />;
}
