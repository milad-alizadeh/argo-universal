import type { McpBrokerCall } from '@repo/contracts/mcp/broker';
import { expect, it } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import {
  bearer,
  brokerCaller,
  identityHost,
  openingAt,
  requireSignIn,
  serverSignedInAs,
  startedSession,
  type IdentityHost,
  type ServerSignIns,
} from '#mocks/mcp-identities';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { addOtherProject } from '#mocks/session-access';
import { mcpSecretService } from './mcp-secrets';

const firstProject = 'project-1';

const asPersonal = 'as Personal';

const asWork = 'as Work';

const personal = 'personal-token';

const work = 'work-token';

/*
 * A secret store that holds the read a call is waiting on, so a test can land a change while that call is in
 * flight (`mocks/gated-secret-store` holds every read; this one holds them only once a test asks).
 */
class HeldSecretStore extends MemorySecretStore {
  private gate = Promise.withResolvers<void>();
  private asked = Promise.withResolvers<void>();
  private holding = false;

  // Resolves once the held read has been asked for, which is when the call under test is in flight.
  get reading(): Promise<void> {
    return this.asked.promise;
  }

  // Holds the next read only, so the change the test lands meanwhile may read Secrets of its own.
  hold(): void {
    this.gate = Promise.withResolvers<void>();
    this.asked = Promise.withResolvers<void>();
    this.holding = true;
  }

  release(): void {
    this.gate.resolve();
  }

  override async get(service: string, account: string): Promise<string | null> {
    if (this.holding) {
      this.holding = false;
      this.asked.resolve();
      await this.gate.promise;
    }

    return super.get(service, account);
  }
}

// One call to the fixture endpoint's echo tool, as the broker passes it on.
const echo = (text: string): Pick<McpBrokerCall, 'tool' | 'arguments'> => ({
  tool: 'echo',
  arguments: { text },
});

type TwoProjects = {
  fixture: IdentityHost;
  server: ServerSignIns;
  otherProject: string;
  caller: Awaited<ReturnType<typeof brokerCaller>>;
  otherCaller: Awaited<ReturnType<typeof brokerCaller>>;
  sessions: { sessionId: string }[];
};

/*
 * The shape #2621 is written against: one server, a Personal and a Work sign-in, and a Project on each, with a live
 * Session in both so a change can be proved against the identity each Session's own token reaches.
 */
async function twoProjects(): Promise<TwoProjects> {
  const fixture = await identityHost();
  const { host, openings } = fixture;

  const server = await serverSignedInAs(fixture, {
    Personal: personal,
    Work: work,
  });

  const otherProject = await addOtherProject(host);

  await host.caller.mcp.selectSignIn({
    projectId: firstProject,
    serverId: server.serverId,
    signInId: requireSignIn(server, 'Personal'),
  });

  await host.caller.mcp.selectSignIn({
    projectId: otherProject,
    serverId: server.serverId,
    signInId: requireSignIn(server, 'Work'),
  });

  const created = await startedSession(host);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: otherProject,
  });

  return {
    fixture,
    server,
    otherProject,
    caller: await brokerCaller(host, openingAt(openings, 0)),
    otherCaller: await brokerCaller(host, openingAt(openings, 1)),
    sessions: [created, elsewhere],
  };
}

const closeAll = async ({
  fixture: { host },
  sessions,
}: TwoProjects): Promise<void> => {
  for (const session of sessions) await closeTestSession(host, session);
};

/*
 * Disconnecting takes the token out of this computer's secret store and stops the next call under that identity;
 * the Project keeps the selection it made, now visibly disconnected, and Argo claims nothing of the provider it
 * never asked (#2621, ADR-0065).
 */
it('blocks the disconnected identity at once and leaves the other Project working', async () => {
  const subject = await twoProjects();
  const { fixture, server, otherProject } = subject;
  const { host, endpoint, secretStore } = fixture;
  const signInId = requireSignIn(server, 'Personal');

  await subject.caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asPersonal),
  });

  const asked = endpoint.requests.length;

  const disconnected = await host.caller.mcp.disconnectSignIn({
    serverId: server.serverId,
    signInId,
  });

  await expect(
    subject.caller.mcp.callTool.mutate({
      server: server.serverId,
      ...echo('after disconnect'),
    }),
  ).rejects.toThrow('no saved token');

  // Neither the disconnection nor the refused call reached the provider, so Argo claims no revocation upstream.
  expect(endpoint.requests.length).toBe(asked);

  await subject.otherCaller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asWork),
  });

  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
    { ...echo(asWork), authorization: bearer(work) },
  ]);
  expect([...secretStore.entries]).toEqual([
    [`${mcpSecretService}\u0000${requireSignIn(server, 'Work')}`, work],
  ]);
  expect(disconnected.signIns).toMatchObject([
    { id: signInId, label: 'Personal', connected: false },
    { label: 'Work', connected: true },
  ]);
  expect(disconnected.projects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        projectId: firstProject,
        signInLabel: 'Personal',
      }),
      expect.objectContaining({ projectId: otherProject, signInLabel: 'Work' }),
    ]),
  );
  expect(
    await host.caller.mcp.listForProject({ projectId: firstProject }),
  ).toMatchObject([
    {
      signInId,
      signInLabel: 'Personal',
      signIns: [{ id: signInId, connected: false }, { connected: true }],
    },
  ]);
  await closeAll(subject);
}, 60_000);

/*
 * The race #2621 cares about: a call already on its way out when the person disconnects. The token is read for
 * every request, so the disconnection wins and the call is refused rather than carried out under an identity the
 * person has just taken back (ADR-0065; `plugins/composition/plugin-account-revocation-composition` is the same
 * shape for a Plugin Account).
 */
it('refuses a call already in flight when its sign-in is disconnected', async () => {
  const secretStore = new HeldSecretStore();
  const fixture = await identityHost(secretStore);
  const { host, endpoint, openings } = fixture;
  const server = await serverSignedInAs(fixture, { Personal: personal });
  const signInId = requireSignIn(server, 'Personal');

  await host.caller.mcp.selectSignIn({
    projectId: firstProject,
    serverId: server.serverId,
    signInId,
  });

  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('before'),
  });

  secretStore.hold();

  const inFlight = caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('in flight'),
  });

  await secretStore.reading;
  await host.caller.mcp.disconnectSignIn({
    serverId: server.serverId,
    signInId,
  });
  secretStore.release();

  // The call in flight is refused as a failure of that server alone, and what came after it says why.
  await expect(inFlight).rejects.toThrow('MCP server notes failed');
  await expect(
    caller.mcp.callTool.mutate({
      server: server.serverId,
      ...echo('after'),
    }),
  ).rejects.toThrow('no saved token');
  expect(endpoint.calls).toEqual([
    { ...echo('before'), authorization: bearer(personal) },
  ]);
  await closeTestSession(host, created);
}, 60_000);

/*
 * Removal names the Projects it would affect and takes a replacement for each: a Project is never left on a sign-in
 * that has gone, nor moved to one it did not choose, and a Project on another sign-in carries on (#2621).
 */
it('removes a sign-in only once every Project on it has named its replacement', async () => {
  const subject = await twoProjects();
  const { fixture, server } = subject;
  const { host, endpoint, secretStore } = fixture;
  const signInId = requireSignIn(server, 'Personal');
  const replacement = requireSignIn(server, 'Work');

  await subject.caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asPersonal),
  });

  const affected = await host.caller.mcp.listSignInProjects({
    serverId: server.serverId,
    signInId,
  });

  expect(affected).toEqual([
    {
      projectId: firstProject,
      projectName: expect.any(String),
      signInId,
      signInLabel: 'Personal',
    },
  ]);

  await expect(
    host.caller.mcp.removeSignIn({ serverId: server.serverId, signInId }),
  ).rejects.toThrow(`${affected[0]?.projectName} must select another sign-in`);

  // The refused removal changed nothing: the Project is still on the identity it chose.
  await subject.caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('still as Personal'),
  });

  const removed = await host.caller.mcp.removeSignIn({
    serverId: server.serverId,
    signInId,
    replacements: [{ projectId: firstProject, signInId: replacement }],
  });

  expect(removed.signIns).toMatchObject([
    { id: replacement, label: 'Work', connected: true },
  ]);
  expect(removed.projects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        projectId: firstProject,
        signInId: replacement,
        signInLabel: 'Work',
      }),
      expect.objectContaining({
        projectId: subject.otherProject,
        signInId: replacement,
      }),
    ]),
  );
  await expect(
    subject.caller.mcp.callTool.mutate({
      server: server.serverId,
      ...echo('after removal'),
    }),
  ).rejects.toThrow('resume this Session');

  // The Project that was on another sign-in all along keeps working, as itself.
  await subject.otherCaller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asWork),
  });

  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
    { ...echo('still as Personal'), authorization: bearer(personal) },
    { ...echo(asWork), authorization: bearer(work) },
  ]);
  expect([...secretStore.entries]).toEqual([
    [`${mcpSecretService}\u0000${replacement}`, work],
  ]);
  await closeAll(subject);
}, 60_000);
