import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { mcpSecretService } from '../mcp/mcp-secrets';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const label = 'Personal';

const pastedToken = 'pasted-personal-token';

const otherToken = 'other-server-token';

type SignInHost = { host: AcpHost; secretStore: MemorySecretStore };

async function signInHost(): Promise<SignInHost> {
  const secretStore = new MemorySecretStore();

  const host = await startAcpEngine({
    steps: [],
    mcpNetwork: { fetch: await fixtureMcpFetch() },
    secretStore,
  });

  return { host, secretStore };
}

const addedServer = async (host: AcpHost, name = 'notes'): Promise<string> => {
  const endpoint = await mcpEndpoint();

  const added = await host.caller.mcp.add({
    name,
    kind: 'https',
    url: endpoint.url,
  });

  return added.id;
};

// The label is the person's own, and a pasted token proves nobody's account, so it is never answered as one.
it('keeps a pasted token out of the answer and claims no account for it', async () => {
  const { host, secretStore } = await signInHost();
  const serverId = await addedServer(host);

  const signIn = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  expect(signIn).toMatchObject({
    serverId,
    label,
    kind: 'token',
    identity: null,
    accountName: null,
    connected: true,
  });
  expect(JSON.stringify(signIn)).not.toContain(pastedToken);
  expect([...secretStore.entries]).toEqual([
    [`argo.core.mcp-servers\u0000${signIn.id}`, pastedToken],
  ]);
}, 30_000);

it('takes the sign-in and its Secret with a removed server', async () => {
  const { host, secretStore } = await signInHost();
  const serverId = await addedServer(host);
  await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  await host.caller.mcp.remove({ id: serverId });

  expect(await host.caller.mcp.list()).toEqual([]);
  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

/*
 * A sign-in belongs to the server it was added for, and only `requireMcpSignIn` says so: a sign-in named under the
 * wrong server would take another server's token off this computer while the answer described the one named (#2621).
 */
it('refuses to disconnect a sign-in belonging to another server and leaves both untouched', async () => {
  const { host, secretStore } = await signInHost();
  const serverId = await addedServer(host);
  const otherServerId = await addedServer(host, 'ledger');

  const foreign = await host.caller.mcp.addSignIn({
    serverId: otherServerId,
    label: 'Work',
    token: otherToken,
  });

  const own = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  await expect(
    host.caller.mcp.disconnectSignIn({ serverId, signInId: foreign.id }),
  ).rejects.toThrow(`MCP server ${serverId} has no sign-in ${foreign.id}`);

  expect(new Map(secretStore.entries)).toEqual(
    new Map([
      [`${mcpSecretService}\u0000${own.id}`, pastedToken],
      [`${mcpSecretService}\u0000${foreign.id}`, otherToken],
    ]),
  );
}, 30_000);
