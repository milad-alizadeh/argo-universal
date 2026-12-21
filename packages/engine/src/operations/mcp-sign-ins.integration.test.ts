import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { MemorySecretStore } from '#mocks/memory-secret-store';

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

const label = 'Personal';

const pastedToken = 'pasted-personal-token';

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

it('keeps a created sign-in out of every Project and its token out of the answer', async () => {
  const { host, secretStore } = await signInHost();
  const serverId = await addedServer(host);

  const signIn = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  expect(signIn).toMatchObject({ serverId, label, kind: 'token' });
  expect(JSON.stringify(signIn)).not.toContain(pastedToken);
  expect([...secretStore.entries]).toEqual([
    [`argo.core.mcp-servers\u0000${signIn.id}`, pastedToken],
  ]);
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([
    { id: serverId, enabled: false, signInId: null, signInLabel: null },
  ]);
}, 30_000);

it('confirms the sole sign-in by its label and shows the label beside the server', async () => {
  const { host } = await signInHost();
  const serverId = await addedServer(host);

  const signIn = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  await host.caller.mcp.enable({ projectId: 'project-1', serverId });

  expect(
    await host.caller.mcp.selectSignIn({
      projectId: 'project-1',
      serverId,
      label,
    }),
  ).toEqual({
    projectId: 'project-1',
    serverId,
    signInId: signIn.id,
    signInLabel: label,
  });
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([
    {
      id: serverId,
      enabled: true,
      signInId: signIn.id,
      signInLabel: label,
      signIns: [{ id: signIn.id, label }],
    },
  ]);
  expect(await host.caller.mcp.list()).toMatchObject([
    {
      id: serverId,
      projects: [{ projectId: 'project-1', signInLabel: label }],
    },
  ]);
}, 30_000);

it('refuses a label that names no sign-in and one that names more than one', async () => {
  const { host } = await signInHost();
  const serverId = await addedServer(host);

  await expect(
    host.caller.mcp.selectSignIn({
      projectId: 'project-1',
      serverId,
      label,
    }),
  ).rejects.toThrow(`No MCP sign-in is labelled ${label}`);

  for (const token of ['first', 'second'])
    await host.caller.mcp.addSignIn({ serverId, label, token });

  await expect(
    host.caller.mcp.selectSignIn({
      projectId: 'project-1',
      serverId,
      label,
    }),
  ).rejects.toThrow(`More than one MCP sign-in is labelled ${label}`);
}, 30_000);

it('takes the sign-ins and their Secrets with a removed server', async () => {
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
