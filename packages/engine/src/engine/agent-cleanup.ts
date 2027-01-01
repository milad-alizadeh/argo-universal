import { waitFor } from 'xstate';
import type { AcpResources } from '../agents';
import type { ManagedMcpServers } from '../mcp';
import type { OpenSessionsActorRef } from '../sessions';

export type CloseAcpResourcesInput = {
  resources: Pick<AcpResources, 'shutdown'>;
  mcpServers: Pick<ManagedMcpServers, 'close'>;
  sessions: OpenSessionsActorRef | undefined;
};

export async function closeAgentResources(
  input: CloseAcpResourcesInput,
): Promise<void> {
  await Promise.all([input.resources.shutdown(), input.mcpServers.close()]);

  if (!input.sessions) return;
  await waitFor(input.sessions, (snapshot) => snapshot.status !== 'active', {
    timeout: Infinity,
  });
}
