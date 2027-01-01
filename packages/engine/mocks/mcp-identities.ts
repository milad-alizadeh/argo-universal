import type {
  McpServerStdio,
  NewSessionRequest,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { assert } from 'vitest';
import { emptySessionInput, startAcpEngine } from './acp-engine';
import { waitForAcpSessionIdle } from './acp-feed';
import {
  fixtureMcpFetch,
  mcpEndpoint,
  type McpEndpointFixture,
} from './mcp-endpoint';
import { MemorySecretStore } from './memory-secret-store';
import { operationCaller } from './operations';
import { plain } from './plain-feed';
import { requireScriptedProcessAt } from './scripted-agent';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type Opening = NewSessionRequest | ResumeSessionRequest;

/*
 * One Server with a managed MCP server a test signs in to more than once, so it can prove which identity received
 * which call: every opening is recorded, and the fixture endpoint accepts any credential and remembers it.
 */
export type IdentityHost = {
  host: AcpHost;
  openings: NewSessionRequest[];
  resumes: ResumeSessionRequest[];
  endpoint: McpEndpointFixture;
  secretStore: MemorySecretStore;
};

export async function identityHost(
  secretStore: MemorySecretStore = new MemorySecretStore(),
): Promise<IdentityHost> {
  const openings: NewSessionRequest[] = [];
  const resumes: ResumeSessionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/new': [{ requests: openings }],
      'session/resume': [{ requests: resumes }],
    },
    mcpNetwork: { fetch: await fixtureMcpFetch() },
    secretStore,
  });

  return {
    host,
    openings,
    resumes,
    endpoint: await mcpEndpoint(),
    secretStore,
  };
}

const serverName = 'notes';

// A managed server signed in to with one pasted token, which every Session on this Server then uses.
export async function serverSignedInWith(
  { host, endpoint }: IdentityHost,
  token: string,
): Promise<{ serverId: string; signInId: string }> {
  const added = await host.caller.mcp.add({
    name: serverName,
    kind: 'https',
    url: endpoint.url,
  });

  const signIn = await host.caller.mcp.addSignIn({
    serverId: added.id,
    label: 'Personal',
    token,
  });

  return { serverId: added.id, signInId: signIn.id };
}

export function openingAt<T extends Opening>(requests: T[], index: number): T {
  const request = requests.at(index);

  assert(request);

  return request;
}

function brokerEntry(request: Opening, name: string): McpServerStdio {
  const server = (request.mcpServers ?? []).find(
    (entry): entry is McpServerStdio =>
      'command' in entry && entry.name === name,
  );

  assert(server, `Opening carries no broker for ${name}`);

  return server;
}

// The Session's broker-scoped token, as the broker process presents it over the control connection.
export function brokerCaller(
  host: AcpHost,
  request: Opening,
  name = serverName,
): ReturnType<typeof operationCaller> {
  const token = brokerEntry(request, name).env.find(
    ({ name: variable }) => variable === 'ARGO_TOKEN',
  );

  assert(token);

  return operationCaller(host, token.value);
}

export const startedSession = async (
  host: AcpHost,
): Promise<{ sessionId: string }> => {
  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);

  return created;
};

/*
 * The Session its Agent dropped, prompted again: the Server resumes it, so the opening a test reads is the one a
 * resume carries rather than the one the Session started with.
 */
export async function resumeSession(
  host: AcpHost,
  created: { sessionId: string },
): Promise<void> {
  const events = await plain(
    host.caller.feed.subscribe({ ...created, after: null }),
  );

  requireScriptedProcessAt(host.agent.processes).exited.resolve();

  for await (const event of events) if (event.type === 'closed') break;

  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Again' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);
}

export const bearer = (token: string): string => `Bearer ${token}`;
