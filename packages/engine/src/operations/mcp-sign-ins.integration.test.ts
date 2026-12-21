import { assert, expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { fixtureMcpFetch, mcpEndpoint } from '#mocks/mcp-endpoint';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { addOtherProject } from '#mocks/session-access';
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

  await host.caller.mcp.enable({
    projectId: 'project-1',
    serverId,
    signInId: signIn.id,
  });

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

/*
 * A sign-in belongs to the server it was added for, and only `requireMcpSignIn` says so: `mcp.disconnectSignIn` and
 * `mcp.removeSignIn` forget a Secret keyed by the sign-in id alone, so a sign-in named under the wrong server would
 * take another server's token off this computer while the answer described the server that was named (#2621).
 */
it('refuses a sign-in belonging to another server and leaves that server untouched', async () => {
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

  await host.caller.mcp.enable({
    projectId: 'project-1',
    serverId,
    signInId: own.id,
  });

  const refusal = `MCP server ${serverId} has no sign-in ${foreign.id}`;

  // Every path that acts on a named sign-in, each asked on its own so one refusal does not stand in for the rest.
  await expect(
    host.caller.mcp.selectSignIn({
      projectId: 'project-1',
      serverId,
      signInId: foreign.id,
    }),
  ).rejects.toThrow(refusal);
  await expect(
    host.caller.mcp.disconnectSignIn({ serverId, signInId: foreign.id }),
  ).rejects.toThrow(refusal);
  await expect(
    host.caller.mcp.removeSignIn({ serverId, signInId: foreign.id }),
  ).rejects.toThrow(refusal);
  await expect(
    host.caller.mcp.enable({
      projectId: 'project-1',
      serverId,
      signInId: foreign.id,
    }),
  ).rejects.toThrow(refusal);

  // Both tokens are still held, and each server still has its own sign-in, so no refusal reached across.
  expect([...secretStore.entries]).toEqual(
    expect.arrayContaining([
      [`${mcpSecretService}\u0000${own.id}`, pastedToken],
      [`${mcpSecretService}\u0000${foreign.id}`, otherToken],
    ]),
  );
  expect([...secretStore.entries]).toHaveLength(2);
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([
    {
      id: serverId,
      signInId: own.id,
      signIns: [{ id: own.id, label, connected: true }],
    },
    {
      id: otherServerId,
      signInId: null,
      signIns: [{ id: foreign.id, label: 'Work', connected: true }],
    },
  ]);
}, 30_000);

type TwoProjectsOnOneServer = {
  host: AcpHost;
  secretStore: MemorySecretStore;
  serverId: string;
  otherProject: string;
  signIns: { personal: string; work: string; spare: string };
};

/*
 * One server with three sign-ins and two Projects on different ones: the shape in which a replacement can be named
 * for a Project that is not losing anything.
 */
async function twoProjectsOnOneServer(): Promise<TwoProjectsOnOneServer> {
  const { host, secretStore } = await signInHost();
  const serverId = await addedServer(host);
  const signIns: Record<string, string> = {};

  for (const [name, signInLabel] of Object.entries({
    personal: label,
    work: 'Work',
    spare: 'Spare',
  })) {
    const added = await host.caller.mcp.addSignIn({
      serverId,
      label: signInLabel,
      token: `${signInLabel.toLowerCase()}-token`,
    });

    signIns[name] = added.id;
  }

  const otherProject = await addOtherProject(host);

  for (const [projectId, signInId] of [
    ['project-1', signIns.personal],
    [otherProject, signIns.work],
  ] as const) {
    assert(signInId);
    await host.caller.mcp.enable({ projectId, serverId, signInId });
  }

  assert(signIns.personal && signIns.work && signIns.spare);

  return {
    host,
    secretStore,
    serverId,
    otherProject,
    signIns: {
      personal: signIns.personal,
      work: signIns.work,
      spare: signIns.spare,
    },
  };
}

/*
 * A replacement answers for a Project that is losing its identity, and for no other. Accepting one for a Project
 * that selected a different sign-in would re-point a Project nothing was happening to, which is the opposite of
 * "Projects using another sign-in continue to work": the whole removal is refused instead (#2621).
 */
it('refuses a replacement named for a Project that is not losing its sign-in', async () => {
  const { host, serverId, otherProject, signIns } =
    await twoProjectsOnOneServer();

  await expect(
    host.caller.mcp.removeSignIn({
      serverId,
      signInId: signIns.personal,
      replacements: [
        { projectId: 'project-1', signInId: signIns.work },
        { projectId: otherProject, signInId: signIns.spare },
      ],
    }),
  ).rejects.toThrow(
    `Project ${otherProject} does not use the sign-in being removed.`,
  );

  // Nothing moved: the Project that was never affected is still on Work, and the sign-in being removed is still here.
  expect(
    await host.caller.mcp.listSignInProjects({
      serverId,
      signInId: signIns.work,
    }),
  ).toEqual([
    {
      projectId: otherProject,
      projectName: expect.any(String),
      signInId: signIns.work,
      signInLabel: 'Work',
    },
  ]);
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([{ id: serverId, signInId: signIns.personal }]);
}, 30_000);

/*
 * The sign-in that is going cannot be the one a Project moves to: it is a valid sign-in of this server right up to
 * the delete, so only this check stops a Project being re-pointed at a row the same write then removes (#2621).
 */
it('refuses a replacement that is the sign-in being removed', async () => {
  const { host, serverId, otherProject, signIns } =
    await twoProjectsOnOneServer();

  await expect(
    host.caller.mcp.removeSignIn({
      serverId,
      signInId: signIns.personal,
      replacements: [{ projectId: 'project-1', signInId: signIns.personal }],
    }),
  ).rejects.toThrow(
    'The replacement cannot be the sign-in that is being removed.',
  );

  expect(
    await host.caller.mcp.listSignInProjects({
      serverId,
      signInId: signIns.personal,
    }),
  ).toEqual([
    {
      projectId: 'project-1',
      projectName: expect.any(String),
      signInId: signIns.personal,
      signInLabel: label,
    },
  ]);
  expect(
    await host.caller.mcp.listForProject({ projectId: otherProject }),
  ).toMatchObject([{ id: serverId, signInId: signIns.work }]);
}, 30_000);

/*
 * ADR-0065 lets an unauthenticated server be enabled with no sign-in, so a Project may enable a server that has
 * none. Once a server has sign-ins, the Project names the one it uses as it enables the server: Argo never falls
 * back to an identity nobody chose, so an enabled row with no selection would promise the Agent a server whose
 * every call Argo then refuses (#2614 story 14).
 */
it('refuses to enable a server that already has sign-ins without naming one', async () => {
  const { host } = await signInHost();
  const serverId = await addedServer(host);

  const signIn = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  await expect(
    host.caller.mcp.enable({ projectId: 'project-1', serverId }),
  ).rejects.toThrow('name the one this Project uses');
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([{ id: serverId, enabled: false, signInId: null }]);
  expect(
    await host.caller.mcp.enable({
      projectId: 'project-1',
      serverId,
      signInId: signIn.id,
    }),
  ).toMatchObject({
    id: serverId,
    enabled: true,
    signInId: signIn.id,
    signInLabel: label,
  });
}, 30_000);

/*
 * Enabling a server is its own explicit action (#2618): a Project that never enabled it would gain every tool the
 * server reaches the moment a sign-in was selected for it, so the selection is refused by name and nothing is
 * written, leaving the server off in that Project.
 */
it('refuses to select a sign-in for a Project that has not enabled the server', async () => {
  const { host } = await signInHost();
  const serverId = await addedServer(host);

  const signIn = await host.caller.mcp.addSignIn({
    serverId,
    label,
    token: pastedToken,
  });

  await expect(
    host.caller.mcp.selectSignIn({
      projectId: 'project-1',
      serverId,
      signInId: signIn.id,
    }),
  ).rejects.toThrow('has not enabled MCP server notes');
  expect(
    await host.caller.mcp.listForProject({ projectId: 'project-1' }),
  ).toMatchObject([{ id: serverId, enabled: false, signInId: null }]);
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: serverId, projects: [] },
  ]);
}, 30_000);
