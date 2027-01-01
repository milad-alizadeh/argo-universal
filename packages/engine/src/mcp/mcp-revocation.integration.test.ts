import type { McpBrokerCall } from '@repo/contracts/mcp/broker';
import { expect, it } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import {
  bearer,
  brokerCaller,
  identityHost,
  openingAt,
  serverSignedInWith,
  startedSession,
} from '#mocks/mcp-identities';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { addOtherProject } from '#mocks/session-access';

const personal = 'personal-token';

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

/*
 * Disconnecting stops the next call from every Session on the Server, whatever its Project, takes the token out of this
 * computer's secret store, and leaves the sign-in there to be connected again. The provider was not asked to revoke a
 * token Argo did not obtain, and Argo claims nothing of it (#2621, ADR-0065).
 */
it('blocks a disconnected sign-in in every Project at once, and keeps it there to connect again', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings, secretStore } = fixture;
  const { serverId, signInId } = await serverSignedInWith(fixture, personal);
  const projectId = await addOtherProject(host);
  const created = await startedSession(host);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId,
  });

  const callers = [
    await brokerCaller(host, openingAt(openings, 0)),
    await brokerCaller(host, openingAt(openings, 1)),
  ];

  for (const caller of callers)
    await caller.mcp.callTool.mutate({ server: serverId, ...echo('before') });

  const asked = endpoint.requests.length;

  expect(
    await host.caller.mcp.disconnectSignIn({ serverId, signInId }),
  ).toMatchObject({
    serverId,
    signIn: { id: signInId, connected: false },
    revocation: 'unsupported',
  });

  for (const caller of callers)
    await expect(
      caller.mcp.callTool.mutate({ server: serverId, ...echo('after') }),
    ).rejects.toThrow('MCP server notes is disconnected');

  expect(endpoint.requests.length).toBe(asked);
  expect([...secretStore.entries]).toEqual([]);
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: serverId, signIn: { id: signInId, connected: false }, failure: null },
  ]);

  // A Session opened now is not given a server it could not call.
  const later = await host.caller.session.new(emptySessionInput);

  expect(
    openingAt(openings, 2).mcpServers?.map(({ name }) => name),
  ).not.toContain('notes');

  for (const session of [created, elsewhere, later])
    await closeTestSession(host, session);
}, 60_000);

/*
 * The race #2621 cares about: a call already on its way out when the person disconnects. The token is read for
 * every request, so the disconnection wins and the call is refused rather than carried out under an identity the
 * person has just taken back (ADR-0065).
 */
it('refuses a call already in flight when its sign-in is disconnected', async () => {
  const secretStore = new HeldSecretStore();
  const fixture = await identityHost(secretStore);
  const { host, endpoint, openings } = fixture;
  const { serverId, signInId } = await serverSignedInWith(fixture, personal);
  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));
  await caller.mcp.callTool.mutate({ server: serverId, ...echo('before') });

  secretStore.hold();

  const inFlight = caller.mcp.callTool.mutate({
    server: serverId,
    ...echo('in flight'),
  });

  await secretStore.reading;
  await host.caller.mcp.disconnectSignIn({ serverId, signInId });
  secretStore.release();

  await expect(inFlight).rejects.toThrow('MCP server notes failed');
  expect(endpoint.calls).toEqual([
    { ...echo('before'), authorization: bearer(personal) },
  ]);
  await closeTestSession(host, created);
}, 60_000);

// The write that blocks the sign-in comes first, so a secret store that will not delete leaves nothing in use.
it('blocks the sign-in even when this computer’s secret store will not delete its token', async () => {
  const secretStore = new MemorySecretStore();
  const fixture = await identityHost(secretStore);
  const { host, endpoint, openings } = fixture;
  const { serverId, signInId } = await serverSignedInWith(fixture, personal);
  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  secretStore.delete = (): Promise<void> =>
    Promise.reject(new Error('The Keychain is locked'));

  await expect(
    host.caller.mcp.disconnectSignIn({ serverId, signInId }),
  ).rejects.toThrow('The Keychain is locked');
  await expect(
    caller.mcp.callTool.mutate({ server: serverId, ...echo('after') }),
  ).rejects.toThrow('MCP server notes is disconnected');
  expect(endpoint.calls).toEqual([]);
  await closeTestSession(host, created);
}, 60_000);
