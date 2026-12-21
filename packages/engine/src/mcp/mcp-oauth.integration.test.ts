import { createServer } from 'node:http';
import type { NewSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { wellKnownMcpServers } from '@repo/contracts/operations';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { connectAsDevice } from '#mocks/engine-channel';
import {
  authorizationServer,
  type AuthorizationSeen,
  type AuthorizationServerOptions,
} from '#mocks/mcp-authorization-server';
import { consentInBrowser } from '#mocks/mcp-consent-browser';
import {
  fixtureMcpFetch,
  mcpEndpoint,
  type McpEndpointFixture,
} from '#mocks/mcp-endpoint';
import { brokerCaller, openingAt } from '#mocks/mcp-identities';
import { MemorySecretStore } from '#mocks/memory-secret-store';
import { serialiseOnOAuthPort } from '#mocks/oauth-port-lock';
import { OAuthListener } from '../plugins';
import { mcpSecretService } from './mcp-secrets';

serialiseOnOAuthPort();

type AcpHost = Awaited<ReturnType<typeof startAcpEngine>>;

type OAuthHost = {
  host: AcpHost;
  seen: AuthorizationSeen;
  secretStore: MemorySecretStore;
  endpoint: McpEndpointFixture;
  openings: NewSessionRequest[];
  // The server Argo would connect: added, with no sign-in yet.
  serverId: string;
};

type HostOptions = AuthorizationServerOptions & {
  requireToken?: string;
  /*
   * The owner's browser, as this test plays it: it is given the consent URL and the fixture browser that would follow
   * it, so a test can let it hang, or send it somewhere the server refuses.
   */
  openBrowser?: (
    url: string,
    browser: (url: string) => Promise<void>,
  ) => Promise<void>;
  consentLimitMs?: number;
};

async function oauthHost({
  requireToken,
  openBrowser,
  consentLimitMs,
  ...options
}: HostOptions = {}): Promise<OAuthHost> {
  const authorization = authorizationServer(options);
  const fetch = await fixtureMcpFetch();
  const secretStore = new MemorySecretStore();

  const endpoint = await mcpEndpoint({
    routes: authorization.routes,
    requireToken,
  });

  const openings: NewSessionRequest[] = [];
  const browser = consentInBrowser(fetch);

  const host = await startAcpEngine({
    steps: [],
    responses: { 'session/new': [{ requests: openings }] },
    mcpNetwork: {
      fetch,
      openBrowser: openBrowser
        ? (url): Promise<void> => openBrowser(url, browser)
        : browser,
      consentLimitMs,
    },
    secretStore,
  });

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  return {
    host,
    seen: authorization.seen,
    secretStore,
    endpoint,
    openings,
    serverId: added.id,
  };
}

const keptFor = (store: MemorySecretStore, signInId: string): string =>
  store.entries.get(`${mcpSecretService}\u0000${signInId}`) ?? '';

// What Argo kept for one sign-in, read back as the token shape rather than as text.
const KeptSecret = z.object({
  access: z.string(),
  refresh: z.string().optional(),
});

const keptToken = (
  store: MemorySecretStore,
  signInId: string,
): z.infer<typeof KeptSecret> =>
  KeptSecret.parse(JSON.parse(keptFor(store, signInId)));

// The loopback callback Argo registers and listens on, written out here rather than read from the code under test.
const callback = 'http://127.0.0.1:51789/callback';

const personal = 'Personal';

const projectId = 'project-1';

it('offers Sentry on the curated list, with the endpoint a Connect adds', async () => {
  const host = await startAcpEngine({ steps: [] });

  expect(await host.caller.mcp.listWellKnown()).toEqual([
    {
      id: 'sentry',
      name: 'Sentry',
      mark: 'sentry',
      url: 'https://mcp.sentry.dev/mcp',
    },
  ]);
  expect(wellKnownMcpServers.map(({ id }) => id)).toContain('sentry');
}, 30_000);

it('registers its own public client, consents with PKCE S256, and keeps the tokens it exchanged', async () => {
  const { host, seen, secretStore, serverId } = await oauthHost();

  const connected = await host.caller.mcp.connect({
    serverId,
    label: personal,
  });

  // A public client of this Server Device alone: Argo's loopback redirect, and no secret to authenticate with.
  expect(seen.registrations).toEqual([
    {
      client_name: 'Argo',
      redirect_uris: [callback],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  ]);

  const [consent] = seen.authorize;
  const challenge = consent?.searchParams.get('code_challenge');

  expect(Object.fromEntries(consent?.searchParams ?? [])).toMatchObject({
    client_id: 'client-1',
    response_type: 'code',
    redirect_uri: callback,
    code_challenge_method: 'S256',
  });

  expect(seen.tokenRequests).toEqual([
    {
      grant_type: 'authorization_code',
      client_id: 'client-1',
      code: expect.any(String),
      code_verifier: expect.any(String),
      redirect_uri: callback,
    },
  ]);
  expect(challenge).toEqual(expect.any(String));

  const [signIn] = connected.signIns;

  expect(signIn).toMatchObject({
    id: connected.signInId,
    label: personal,
    kind: 'oauth',
    connected: true,
  });
  // A Connect grants no Project anything (ADR-0065).
  expect(connected.projects).toEqual([]);

  // The tokens are Secrets of the Server's own, and no answer carries them.
  expect(keptToken(secretStore, connected.signInId)).toMatchObject({
    access: 'access-1',
    refresh: expect.any(String),
  });
  expect(JSON.stringify(connected)).not.toContain('access-1');
}, 30_000);

it('presents the token it was given to the server, and hands the Agent process none of it', async () => {
  const { host, endpoint, openings, secretStore, serverId } = await oauthHost({
    requireToken: 'access-1',
  });

  const { signInId } = await host.caller.mcp.connect({
    serverId,
    label: personal,
  });

  await host.caller.mcp.enable({
    projectId,
    serverId,
    signInId,
  });

  const created = await host.caller.session.new(emptySessionInput);
  const opening = openingAt(openings, 0);
  const caller = await brokerCaller(host, opening);

  await caller.mcp.tools.query({ server: serverId });
  await caller.mcp.callTool.mutate({
    server: serverId,
    tool: 'echo',
    arguments: { text: 'through the Server' },
  });

  expect(endpoint.calls).toEqual([
    {
      tool: 'echo',
      arguments: { text: 'through the Server' },
      authorization: 'Bearer access-1',
    },
  ]);

  // Everything the Agent process is handed, and everything it may read back.
  const kept = keptToken(secretStore, signInId);

  expect(JSON.stringify(opening)).not.toContain('access-1');
  expect(JSON.stringify(opening)).not.toContain(kept.refresh ?? 'no refresh');
  expect(JSON.stringify(await host.caller.mcp.list())).not.toContain(
    'access-1',
  );
  expect(
    JSON.stringify(await caller.mcp.tools.query({ server: serverId })),
  ).not.toContain('access-1');
  await closeTestSession(host, created);
}, 30_000);

it('refreshes a token that has run out and keeps the same sign-in, without asking the person again', async () => {
  const { host, endpoint, openings, secretStore, seen, serverId } =
    await oauthHost({
      accessTokens: ['access-1', 'access-2'],
      expiresInSeconds: [30, 3_600],
      requireToken: 'access-2',
    });

  const { signInId } = await host.caller.mcp.connect({
    serverId,
    label: personal,
  });

  await host.caller.mcp.enable({
    projectId,
    serverId,
    signInId,
  });

  const exchanged = keptToken(secretStore, signInId);
  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await caller.mcp.callTool.mutate({
    server: serverId,
    tool: 'echo',
    arguments: { text: 'after the refresh' },
  });

  // The call the vendor answered carried the refreshed token, and the refresh was Argo's own.
  expect(endpoint.calls).toEqual([
    {
      tool: 'echo',
      arguments: { text: 'after the refresh' },
      authorization: 'Bearer access-2',
    },
  ]);
  expect(seen.tokenRequests).toMatchObject([
    { grant_type: 'authorization_code' },
    {
      grant_type: 'refresh_token',
      client_id: 'client-1',
      refresh_token: exchanged.refresh,
    },
  ]);
  // The person was not sent to the browser again, and no second client was registered.
  expect(seen.authorize).toHaveLength(1);
  expect(seen.registrations).toHaveLength(1);

  // The same sign-in, with the rotated pair kept under it, and the Project still on it.
  const [signIn] = await host.caller.mcp.list();

  expect(signIn?.signIns).toMatchObject([
    { id: signInId, label: personal, kind: 'oauth', connected: true },
  ]);
  expect(signIn?.projects).toMatchObject([
    { projectId, signInId, signInLabel: personal },
  ]);
  expect(keptToken(secretStore, signInId)).toMatchObject({
    access: 'access-2',
    refresh: expect.not.stringMatching(`^${exchanged.refresh}$`),
  });
  await closeTestSession(host, created);
}, 30_000);

it('forgets a token whose refresh the server refuses, and leaves the sign-in to be connected again', async () => {
  const { host, endpoint, openings, secretStore, serverId } = await oauthHost({
    expiresInSeconds: [30],
    refusesRefresh: true,
    requireToken: 'access-1',
  });

  const { signInId } = await host.caller.mcp.connect({
    serverId,
    label: personal,
  });

  await host.caller.mcp.enable({
    projectId,
    serverId,
    signInId,
  });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await expect(caller.mcp.tools.query({ server: serverId })).rejects.toThrow(
    'MCP server notes failed',
  );

  // The refused refresh token is not spent again, and the stale access token never reached the server.
  expect(keptFor(secretStore, signInId)).toBe('');
  expect(endpoint.calls).toEqual([]);
  expect(endpoint.requests).toEqual([]);

  // The sign-in stays visible and disconnected, and the Project keeps the selection it made.
  const [row] = await host.caller.mcp.list();

  expect(row?.signIns).toMatchObject([
    { id: signInId, label: personal, kind: 'oauth', connected: false },
  ]);
  expect(row?.projects).toMatchObject([
    { projectId, signInId, signInLabel: personal },
  ]);
  await closeTestSession(host, created);
}, 30_000);

it('restores the same sign-in when the server confirms the identity again', async () => {
  const { host, secretStore, seen, serverId } = await oauthHost({
    accessTokens: ['access-1', 'access-2'],
    identities: { 'access-1': 'user-1', 'access-2': 'user-1' },
  });

  const first = await host.caller.mcp.connect({ serverId, label: personal });

  await host.caller.mcp.enable({
    projectId,
    serverId,
    signInId: first.signInId,
  });

  const again = await host.caller.mcp.connect({ serverId, label: 'Whoever' });

  // The same sign-in, under the label it already had, with the Project still on it.
  expect(again.signInId).toBe(first.signInId);
  expect(again.signIns).toMatchObject([
    { id: first.signInId, label: personal, identity: 'user-1' },
  ]);
  expect(again.projects).toMatchObject([
    { projectId, signInId: first.signInId },
  ]);

  // Each identity was confirmed with the token it was issued for, and the newest token is the one kept.
  expect(seen.identityReads).toEqual(['Bearer access-1', 'Bearer access-2']);
  expect(keptToken(secretStore, first.signInId)).toMatchObject({
    access: 'access-2',
  });
  expect([...secretStore.entries]).toHaveLength(1);
}, 30_000);

it('refuses a sign-in the server confirms belongs to someone else, and changes nothing', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    accessTokens: ['access-1', 'access-2'],
    identities: { 'access-1': 'user-1', 'access-2': 'someone-else' },
  });

  const first = await host.caller.mcp.connect({ serverId, label: personal });

  await expect(
    host.caller.mcp.connect({
      serverId,
      label: personal,
      signInId: first.signInId,
    }),
  ).rejects.toThrow('belongs to someone else');

  // The refused authorization took nothing over: the sign-in keeps its identity and its own token.
  const [row] = await host.caller.mcp.list();

  expect(row?.signIns).toMatchObject([
    { id: first.signInId, label: personal, identity: 'user-1' },
  ]);
  expect(keptToken(secretStore, first.signInId)).toMatchObject({
    access: 'access-1',
  });
  expect([...secretStore.entries]).toHaveLength(1);
}, 30_000);

it('makes a fresh sign-in each time when the server confirms no identity', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    accessTokens: ['access-1', 'access-2'],
  });

  const first = await host.caller.mcp.connect({ serverId, label: personal });
  const work = await host.caller.mcp.connect({ serverId, label: 'Work' });

  // Nothing identifies the second authorization as the first person, so it is its own sign-in (ADR-0065).
  expect(work.signInId).not.toBe(first.signInId);
  expect(work.signIns).toMatchObject([
    { id: first.signInId, label: personal, identity: null },
    { id: work.signInId, label: 'Work', identity: null },
  ]);
  expect(keptToken(secretStore, first.signInId)).toMatchObject({
    access: 'access-1',
  });
  expect(keptToken(secretStore, work.signInId)).toMatchObject({
    access: 'access-2',
  });
}, 30_000);

/*
 * The same rule when the person names the sign-in to connect again. Argo has verified nothing, so it cannot tell
 * this browser's account from that sign-in's: rebinding its token in place would hand every Project on it whichever
 * account the browser happened to be signed in to, still under the label they chose (#2622, #2614 stories 21-22).
 */
it('makes a new sign-in rather than rebinding a named one the server confirms nothing about', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    accessTokens: ['work-token', 'someone-elses-token'],
  });

  const work = await host.caller.mcp.connect({ serverId, label: 'Work' });

  await host.caller.mcp.enable({
    projectId,
    serverId,
    signInId: work.signInId,
  });

  const again = await host.caller.mcp.connect({
    serverId,
    label: 'Work',
    signInId: work.signInId,
  });

  // Work was left alone, token and all, and the unverifiable authorization is a sign-in of its own.
  expect(again.signInId).not.toBe(work.signInId);
  expect(keptToken(secretStore, work.signInId)).toMatchObject({
    access: 'work-token',
  });
  expect(keptToken(secretStore, again.signInId)).toMatchObject({
    access: 'someone-elses-token',
  });
  expect(again.signIns).toHaveLength(2);

  // The Project that chose Work is still on Work, and nothing the new sign-in holds reaches it.
  expect(again.projects).toMatchObject([
    { projectId, signInId: work.signInId, signInLabel: 'Work' },
  ]);
}, 30_000);

it('tells a paired Device the sign-in has to be finished on the Server Device', async () => {
  const { host, seen, secretStore, serverId } = await oauthHost();
  const { ticket } = host.pairing.mint();
  const phone = await connectAsDevice(host, { ticket, name: 'Milad iPhone' });

  await expect(
    phone.caller.mcp.connect.mutate({ serverId, label: personal }),
  ).rejects.toThrow('Sign in to notes on the Server Device');

  // The browser was never opened and nothing was registered or kept for a sign-in that cannot finish there.
  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIns).toEqual([]);
}, 30_000);

it('gives up a sign-in the person declined and frees the callback port again', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    declinesConsent: true,
  });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow('was declined in the browser');

  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIns).toEqual([]);

  // The listener let the port go, so the next sign-in can bind it.
  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(51_789, '127.0.0.1', resolve);
  });
  await new Promise<void>((resolve) => listener.close(() => resolve()));
}, 30_000);

it('refuses a sign-in the server will not say the account for, rather than making a second one', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    accessTokens: ['access-1', 'access-2'],
    identities: { 'access-1': 'user-1' },
  });

  const first = await host.caller.mcp.connect({ serverId, label: personal });

  // The second authorization gets a token the server will not name an account for, so nothing is verified.
  await expect(
    host.caller.mcp.connect({ serverId, label: 'Work' }),
  ).rejects.toThrow('would not say which account this sign-in is for');

  expect((await host.caller.mcp.list())[0]?.signIns).toMatchObject([
    { id: first.signInId, identity: 'user-1' },
  ]);
  expect([...secretStore.entries]).toHaveLength(1);
}, 30_000);

it('gives up a sign-in nobody finished in the browser and frees the callback port', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    openBrowser: () => new Promise(() => {}),
    consentLimitMs: 50,
  });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow('was not finished in time');

  expect([...secretStore.entries]).toEqual([]);

  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(51_789, '127.0.0.1', resolve);
  });
  await new Promise<void>((resolve) => listener.close(() => resolve()));
}, 30_000);

it('refuses to connect one account as a second sign-in of the same server', async () => {
  const { host, serverId } = await oauthHost({
    identities: { 'access-1': 'user-1' },
  });

  const connected = await host.caller.mcp.connect({
    serverId,
    label: personal,
  });

  // A sign-in the person pasted a token into, which nothing has yet confirmed an account for.
  const pasted = await host.caller.mcp.addSignIn({
    serverId,
    label: 'Work',
    token: 'pasted-token',
  });

  await expect(
    host.caller.mcp.connect({
      serverId,
      label: 'Work',
      signInId: pasted.id,
    }),
  ).rejects.toThrow('belongs to someone else');

  expect((await host.caller.mcp.list())[0]?.signIns).toMatchObject([
    { id: connected.signInId, identity: 'user-1', kind: 'oauth' },
    { id: pasted.id, identity: null, kind: 'token' },
  ]);
}, 30_000);

/*
 * A browser that opens and never comes back, with the URL it was sent to: the sign-in is then waiting on the callback
 * and holding the port, which is where a Connect that is given up, or a second one, finds it.
 */
type WaitingBrowser = {
  // Resolves with the consent URL the browser was sent to, so a test knows the callback is bound and waiting.
  opened: Promise<string>;
  // Every URL a browser was opened with, so a test can prove a refused Connect opened none.
  opens: string[];
  openBrowser: (url: string) => Promise<void>;
};

const browserThatWaits = (): WaitingBrowser => {
  const opened = Promise.withResolvers<string>();
  const opens: string[] = [];

  return {
    opened: opened.promise,
    opens,
    openBrowser: (url) => {
      opens.push(url);
      opened.resolve(url);

      return new Promise<void>(() => {});
    },
  };
};

// A listener that answers no callback: it is bound to hold or test the port, never to finish a sign-in.
const noSignIn = (): undefined => {};

// The very listener a Plugin's own sign-in binds the one callback port with.
const pluginsOwnListener = (): OAuthListener =>
  new OAuthListener(noSignIn, () => {});

// Whether the callback port is free now, proved by binding it as a Plugin sign-in would.
async function pluginSignInCanBind(): Promise<boolean> {
  const listener = pluginsOwnListener();
  const bound = await listener.listen();
  listener.close();
  await listener.closed();

  return bound;
}

it('lets the callback port go the moment a Connect is given up, so a Plugin sign-in can bind it', async () => {
  const { opened, openBrowser } = browserThatWaits();

  const { host, secretStore, serverId } = await oauthHost({
    openBrowser,
    // The person has the whole five minutes left in the browser, which is what a given-up Connect must not wait out.
    consentLimitMs: 300_000,
  });

  const givenUp = new AbortController();
  const screen = host.createCaller({ signal: givenUp.signal });

  const connecting = screen.mcp.connect({ serverId, label: personal });
  await opened;
  givenUp.abort();

  await expect(connecting).rejects.toThrow(
    'The sign-in was given up before it was finished in the browser.',
  );
  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIns).toEqual([]);
  expect(await pluginSignInCanBind()).toBe(true);
}, 30_000);

it('refuses a second Connect while one is already waiting in the browser', async () => {
  const { opened, opens, openBrowser } = browserThatWaits();

  const { host, serverId, seen } = await oauthHost({
    openBrowser,
    consentLimitMs: 300_000,
  });

  const givenUp = new AbortController();
  const screen = host.createCaller({ signal: givenUp.signal });
  const waiting = screen.mcp.connect({ serverId, label: personal });

  try {
    await opened;

    await expect(
      host.caller.mcp.connect({ serverId, label: 'Work' }),
    ).rejects.toThrow('A sign-in is already waiting in the browser');

    // The second Connect opened no browser of its own and registered no second client; the first is still waiting.
    expect(opens).toHaveLength(1);
    expect(seen.registrations).toHaveLength(1);
  } finally {
    givenUp.abort();
    await expect(waiting).rejects.toThrow('given up');
  }
}, 30_000);

it('says a sign-in is in the way when the callback port is already taken, rather than naming a port to free', async () => {
  const { host, serverId } = await oauthHost();

  const taken = pluginsOwnListener();

  expect(await taken.listen()).toBe(true);

  try {
    await expect(
      host.caller.mcp.connect({ serverId, label: personal }),
    ).rejects.toThrow(
      /Another sign-in is already waiting.*port 51789 is in use/u,
    );
  } finally {
    taken.close();
    await taken.closed();
  }
}, 30_000);

it('names the status and error code when the server refuses the sign-in page', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    // A client the server does not have, as a misregistered client is: its consent page is refused, not shown.
    openBrowser: (url, browser) =>
      browser(url.replace('client_id=client-1', 'client_id=client-9')),
  });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow(
    /could not be started: .* answered 400 \(invalid_client\)/u,
  );

  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

it('says the server refused the sign-in, with the status it refused it with', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    refusesExchange: true,
  });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow('refused the sign-in (400)');

  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIns).toEqual([]);
}, 30_000);

it('says a server does not say how to sign in when it serves no metadata', async () => {
  const { host, seen, serverId } = await oauthHost({ announcesSignIn: false });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow(/does not say how to sign in \(404\)/u);

  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
}, 30_000);

it('says a server does not register clients when its metadata declares no registration', async () => {
  const { host, seen, serverId } = await oauthHost({ registersClients: false });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow('does not register clients');

  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
}, 30_000);

it('tells a paired Device where to sign in even for a server this Server does not have', async () => {
  const { host, seen } = await oauthHost();
  const { ticket } = host.pairing.mint();
  const phone = await connectAsDevice(host, { ticket, name: 'Milad iPhone' });

  await expect(
    phone.caller.mcp.connect.mutate({
      serverId: 'no-such-server',
      label: personal,
    }),
  ).rejects.toThrow('on the Server Device');

  expect(seen.registrations).toEqual([]);
}, 30_000);

/*
 * An authorization server's own metadata is outside data (`CODING_STANDARDS.md`, Adapters): one that answers but
 * says nothing Argo can sign in with is refused in words the person can act on and counted, rather than reaching
 * them as a `ZodError` over the wire. RFC 8414 defines many more fields than Argo reads, so the extra ones are no
 * reason to refuse it.
 */
it('refuses metadata it cannot read in words, having registered and kept nothing', async () => {
  const { host, seen, secretStore, serverId } = await oauthHost({
    announcesNothingUsable: true,
  });

  await expect(
    host.caller.mcp.connect({ serverId, label: personal }),
  ).rejects.toThrow('does not say how to sign in in a way Argo understands');

  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIns).toEqual([]);
}, 30_000);
