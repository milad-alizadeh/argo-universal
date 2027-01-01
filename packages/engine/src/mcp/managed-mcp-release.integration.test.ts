import { mcpServer } from '@repo/db/schema';
import { expect, it } from 'vitest';
import { openTestDatabase } from '#mocks/database';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { ManagedMcpServers } from './managed-mcp';
import type { ManagedMcpRequest } from './mcp-opening';
import { McpSecrets } from './mcp-secrets';

const opening = (token: string): ManagedMcpRequest => ({
  sessionId: 'session-1',
  agentId: 'agent-1',
  cwd: '/checkout',
  environment: { home: '/home', cliDirectory: '/cli' },
  brokerToken: () => token,
  takesMcpServers: true,
});

// An old connection can retire after the Session has already resumed on a new one.
it('keeps what a resumed Session was given when its former access is released late', async () => {
  const { database } = openTestDatabase();
  const endpoint = await mcpEndpoint();

  database
    .insert(mcpServer)
    .values({ id: 'notes', name: 'notes', kind: 'https', url: endpoint.url })
    .run();

  const servers = new ManagedMcpServers(
    () => database,
    new McpSecrets(new MemorySecretStore()),
    { fetch: await fixtureMcpFetch() },
  );

  const former = opening('former');
  const resumed = opening('resumed');
  const caller = { sessionId: resumed.sessionId };
  servers.entries(former);
  servers.entries(resumed);

  servers.releaseSession(former.sessionId, former.brokerToken);
  await expect(servers.tools(caller, 'notes')).resolves.toMatchObject({
    name: 'notes',
  });

  servers.releaseSession(resumed.sessionId, resumed.brokerToken);
  await expect(servers.tools(caller, 'notes')).rejects.toThrow(
    'resume this Session',
  );
  await servers.close();
});
