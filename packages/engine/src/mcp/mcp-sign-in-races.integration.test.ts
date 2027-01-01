import { expect, it, vi } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { bearer, brokerCaller, openingAt } from '#mocks/mcp-identities';
import {
  ada,
  grace,
  searchIssues,
  sentry,
  sentryHost,
  serverName,
} from '#mocks/mcp-sentry-host';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { serialiseOnOAuthPort } from '#mocks/oauth-port-lock';

serialiseOnOAuthPort();

type HeldRequest = {
  arm: () => void;
  reached: Promise<void>;
  release: () => void;
  onRequest: (body: string) => Promise<void>;
};

// Holds the first request whose body has this text, once armed, until the test lets it go.
function held(text: string): HeldRequest {
  const reached = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  let armed = false;

  return {
    arm: () => {
      armed = true;
    },
    reached: reached.promise,
    release: released.resolve,
    onRequest: async (body) => {
      if (!armed || !body.includes(text)) return;
      armed = false;
      reached.resolve();
      await released.promise;
    },
  };
}

// The browser is done by then, but the account has not changed yet, so Cancel must still mean what it says.
it.each([
  { during: 'the token exchange', text: 'authorization_code', revoked: [] },
  { during: 'the account read', text: 'whoami', revoked: ['b'] },
])(
  'keeps the connected account when Connect is cancelled during $during',
  async ({ text, revoked }) => {
    const request = held(text);

    const { host, secretStore, seen } = await sentryHost({
      accounts: { a: ada, b: grace },
      onRequest: request.onRequest,
    });

    const first = await host.caller.mcp.connect({ serverId: sentry });
    const before = [...secretStore.entries];
    request.arm();

    const second = Promise.allSettled([
      host.caller.mcp.connect({ serverId: sentry }),
    ]);

    await request.reached;
    await host.caller.mcp.cancelConnect({ serverId: sentry });
    request.release();

    expect(await second).toMatchObject([
      { reason: { message: expect.stringContaining('was given up') } },
    ]);
    expect(await host.caller.mcp.list()).toMatchObject([
      { signIn: { id: first.signIn.id, identity: ada.id, connected: true } },
    ]);
    expect([...secretStore.entries]).toEqual(before);
    expect(
      seen.revocations
        .map(({ token }) => token)
        .filter((token) => !token?.startsWith('refresh-')),
    ).toEqual(revoked);
  },
  30_000,
);

it('keeps nothing when the server is removed while it is being connected', async () => {
  const request = held('whoami');

  const { host, secretStore, seen } = await sentryHost({
    accounts: { a: ada, b: ada },
    onRequest: request.onRequest,
  });

  await host.caller.mcp.connect({ serverId: sentry });
  request.arm();

  const second = Promise.allSettled([
    host.caller.mcp.connect({ serverId: sentry }),
  ]);

  await request.reached;
  await host.caller.mcp.remove({ id: sentry });
  request.release();

  expect(await second).toMatchObject([
    { reason: { message: expect.stringContaining('changed or removed') } },
  ]);
  expect(await host.caller.mcp.list()).toEqual([]);
  expect([...secretStore.entries]).toEqual([]);
  expect(seen.revocations.map(({ token }) => token)).toContain('b');
  // The refusal holds up no other write.
  await host.caller.agent.setAccess({ enabled: true });
}, 30_000);

/*
 * The Writer keeps a write that storage refused and tries it again, so a Connect the person was told had failed must
 * not land later either.
 */
it.each([
  { who: 'the same account', person: ada },
  { who: 'another account', person: grace },
])(
  'leaves the sign-in as it was when $who connects and storage refuses it',
  async ({ person }) => {
    const { host, openings, endpoint, secretStore, seen } = await sentryHost({
      accounts: { a: ada, b: person },
    });

    const { signIn } = await host.caller.mcp.connect({ serverId: sentry });
    const before = [...secretStore.entries];
    const created = await host.caller.session.new(emptySessionInput);
    const caller = await brokerCaller(host, openingAt(openings, 0), serverName);

    host.database.$client.exec(
      "CREATE TRIGGER reject_sign_in BEFORE INSERT ON mcp_sign_in BEGIN SELECT RAISE(FAIL, 'storage failing'); END",
    );

    await expect(host.caller.mcp.connect({ serverId: sentry })).rejects.toThrow(
      'Failed query',
    );

    host.database.$client.exec('DROP TRIGGER reject_sign_in');
    // A later write commits only once the Writer has tried the refused one again.
    await vi.waitFor(() => host.caller.agent.setAccess({ enabled: true }), {
      timeout: 10_000,
      interval: 200,
    });

    expect([...secretStore.entries]).toEqual(before);
    expect(await host.caller.mcp.list()).toMatchObject([
      { signIn: { id: signIn.id, identity: ada.id, connected: true } },
    ]);
    expect(seen.revocations.map(({ token }) => token)).toContain('b');
    await caller.mcp.callTool.mutate(searchIssues);
    expect(endpoint.calls.at(-1)?.authorization).toBe(bearer('a'));
    await closeTestSession(host, created);
  },
  30_000,
);

// The OS store answers a delete only when the test says so.
class SlowToDelete extends MemorySecretStore {
  public readonly deleting = Promise.withResolvers<void>();
  public readonly deleted = Promise.withResolvers<void>();
  public override async delete(
    service: string,
    account: string,
  ): Promise<void> {
    this.deleting.resolve();
    await this.deleted.promise;
    await super.delete(service, account);
  }
}

it('does not refresh a token that a Disconnect is still deleting', async () => {
  const request = held('"initialize"');
  const secretStore = new SlowToDelete();

  const { host, openings, endpoint, seen } = await sentryHost({
    accounts: { a: ada, b: ada, c: ada },
    expiresInSeconds: [30],
    secretStore,
    onRequest: request.onRequest,
  });

  const { signIn } = await host.caller.mcp.connect({ serverId: sentry });
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0), serverName);
  request.arm();
  const call = Promise.allSettled([caller.mcp.callTool.mutate(searchIssues)]);

  await request.reached;
  const grants = seen.tokenRequests.length;

  const disconnecting = host.caller.mcp.disconnectSignIn({
    serverId: sentry,
    signInId: signIn.id,
  });

  await secretStore.deleting.promise;
  request.release();

  expect(await call).toMatchObject([
    { reason: { message: expect.stringContaining('argo-sentry failed') } },
  ]);
  secretStore.deleted.resolve();
  await disconnecting;

  expect(seen.tokenRequests).toHaveLength(grants);
  expect(endpoint.calls.map(({ tool }) => tool)).toEqual(['whoami']);
  expect([...secretStore.entries]).toEqual([]);
  await closeTestSession(host, created);
}, 30_000);
