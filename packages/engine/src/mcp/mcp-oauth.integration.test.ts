import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import type { NewSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import { connectAsDevice } from '#mocks/engine-channel';
import { authorizationServer } from '#mocks/mcp-authorization-server';
import type {
  AuthorizationSeen,
  AuthorizationServerOptions,
} from '#mocks/mcp-authorization-state';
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

it('registers its own public client, consents with PKCE S256, and keeps the tokens it exchanged', async () => {
  const { host, seen, secretStore, endpoint, serverId } = await oauthHost();

  const connected = await host.caller.mcp.connect({ serverId });

  // A public client of this Server Device alone: Argo's loopback redirect, and no secret to authenticate with.
  expect(seen.registrations).toEqual([
    {
      client_name: 'Argo',
      redirect_uris: [callback],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      application_type: 'native',
    },
  ]);

  const [consent] = seen.authorize;
  const challenge = consent?.searchParams.get('code_challenge');

  expect(Object.fromEntries(consent?.searchParams ?? [])).toMatchObject({
    client_id: 'client-1',
    response_type: 'code',
    redirect_uri: callback,
    code_challenge_method: 'S256',
    resource: endpoint.url,
  });

  expect(seen.tokenRequests).toEqual([
    {
      grant_type: 'authorization_code',
      client_id: 'client-1',
      code: expect.any(String),
      code_verifier: expect.any(String),
      redirect_uri: callback,
      resource: endpoint.url,
    },
  ]);
  expect(challenge).toEqual(expect.any(String));

  // This server declares no way to say whose account it is, so Argo names none.
  expect(connected).toMatchObject({
    serverId,
    signIn: {
      kind: 'oauth',
      label: null,
      identity: null,
      accountName: null,
      connected: true,
    },
  });

  // The tokens are Secrets of the Server's own, and no answer carries them.
  expect(keptToken(secretStore, connected.signIn.id)).toMatchObject({
    access: 'access-1',
    refresh: expect.any(String),
  });
  expect(JSON.stringify(connected)).not.toContain('access-1');
}, 30_000);

it('presents the token it was given to the server, and hands the Agent process none of it', async () => {
  const { host, endpoint, openings, secretStore, serverId } = await oauthHost({
    requireToken: 'access-1',
  });

  const {
    signIn: { id: signInId },
  } = await host.caller.mcp.connect({ serverId });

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

  const {
    signIn: { id: signInId },
  } = await host.caller.mcp.connect({ serverId });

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
      resource: endpoint.url,
    },
  ]);
  // The person was not sent to the browser again, and no second client was registered.
  expect(seen.authorize).toHaveLength(1);
  expect(seen.registrations).toHaveLength(1);

  // The same sign-in, with the rotated pair kept under it.
  expect((await host.caller.mcp.list())[0]?.signIn).toMatchObject({
    id: signInId,
    connected: true,
  });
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

  const {
    signIn: { id: signInId },
  } = await host.caller.mcp.connect({ serverId });

  const created = await host.caller.session.new(emptySessionInput);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await expect(caller.mcp.tools.query({ server: serverId })).rejects.toThrow(
    'MCP server notes failed',
  );

  // The refused refresh token is not spent again, and the stale access token never reached the server.
  expect(keptFor(secretStore, signInId)).toBe('');
  expect(endpoint.calls).toEqual([]);
  expect(endpoint.requests).toEqual([]);

  // The sign-in stays visible and says it is not connected.
  expect((await host.caller.mcp.list())[0]?.signIn).toMatchObject({
    id: signInId,
    connected: false,
  });
  await closeTestSession(host, created);
}, 30_000);

// The person walks from the phone to the Server Device, and a phone they lock on the way drops its Connection.
it('finishes a Connect a paired Device started after that Device has gone', async () => {
  const opened = Promise.withResolvers<void>();
  const atTheComputer = Promise.withResolvers<void>();

  const { host, seen, serverId } = await oauthHost({
    openBrowser: async (url, browser) => {
      opened.resolve();
      await atTheComputer.promise;
      await browser(url);
    },
  });

  const { ticket } = host.pairing.mint();
  const phone = await connectAsDevice(host, { ticket, name: 'A phone' });

  const connection = new AbortController();

  const asked = Promise.allSettled([
    phone.caller.mcp.connect.mutate(
      { serverId },
      { signal: connection.signal },
    ),
  ]);

  await opened.promise;
  connection.abort();
  await asked;
  atTheComputer.resolve();

  await expect
    .poll(async () => (await host.caller.mcp.list())[0]?.signIn?.connected)
    .toBe(true);
  expect(seen.authorize).toHaveLength(1);
}, 30_000);

it('frees the callback port when the Server stops while a paired Device’s Connect waits', async () => {
  const { opened, openBrowser } = browserThatWaits();
  const { host, serverId } = await oauthHost({ openBrowser });
  const { ticket } = host.pairing.mint();
  const phone = await connectAsDevice(host, { ticket, name: 'A phone' });

  const connecting = Promise.allSettled([
    phone.caller.mcp.connect.mutate({ serverId }),
  ]);

  await opened;
  await host.stop();
  await connecting;

  await expect.poll(pluginSignInCanBind).toBe(true);
}, 30_000);

it('cancels from a paired Device the Connect it started', async () => {
  const { opened, openBrowser } = browserThatWaits();
  const { host, serverId } = await oauthHost({ openBrowser });
  const { ticket } = host.pairing.mint();
  const phone = await connectAsDevice(host, { ticket, name: 'A phone' });

  const connecting = Promise.allSettled([
    phone.caller.mcp.connect.mutate({ serverId }),
  ]);

  await opened;
  await phone.caller.mcp.cancelConnect.mutate({ serverId });

  expect(await connecting).toMatchObject([
    { reason: { message: expect.stringContaining('was given up') } },
  ]);
  expect((await host.caller.mcp.list())[0]?.signIn).toBeNull();
}, 30_000);

it('gives up a sign-in the person declined and frees the callback port again', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    declinesConsent: true,
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'was declined in the browser',
  );

  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIn).toBeNull();

  // The listener let the port go, so the next sign-in can bind it.
  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(51_789, '127.0.0.1', resolve);
  });
  await new Promise<void>((resolve) => listener.close(() => resolve()));
}, 30_000);

it('gives up a sign-in nobody finished in the browser and frees the callback port', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    openBrowser: () => new Promise(() => {}),
    consentLimitMs: 50,
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'was not finished in time',
  );

  expect([...secretStore.entries]).toEqual([]);

  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(51_789, '127.0.0.1', resolve);
  });
  await new Promise<void>((resolve) => listener.close(() => resolve()));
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

  const connecting = screen.mcp.connect({ serverId });
  await opened;
  givenUp.abort();

  await expect(connecting).rejects.toThrow(
    'The sign-in was given up before it was finished in the browser.',
  );
  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIn).toBeNull();
  expect(await pluginSignInCanBind()).toBe(true);
}, 30_000);

/*
 * A browser tab the person closed tells Argo nothing, so a page opened on any Device says a sign-in is waiting and can
 * give it up, rather than leaving every other Connect refused until its five minutes are over.
 */
it('cancels a waiting Connect from another screen, and frees the callback port', async () => {
  const { opened, openBrowser } = browserThatWaits();
  const { host, serverId } = await oauthHost({ openBrowser });

  const connecting = Promise.allSettled([
    host.caller.mcp.connect({ serverId }),
  ]);

  await opened;

  await host.caller.mcp.cancelConnect({ serverId });

  expect(await connecting).toMatchObject([
    { reason: { message: expect.stringContaining('was given up') } },
  ]);

  expect(await pluginSignInCanBind()).toBe(true);
}, 30_000);

// The token was made for the address the person connected, so one they then point the server at is never sent it.
it('refuses a Connect whose server was pointed somewhere else meanwhile', async () => {
  const added = Promise.withResolvers<() => Promise<void>>();

  const { host, secretStore, serverId } = await oauthHost({
    openBrowser: async (url, browser) => {
      await (
        await added.promise
      )();
      await browser(url);
    },
  });

  added.resolve(async (): Promise<void> => {
    await host.caller.mcp.update({
      id: serverId,
      url: 'https://elsewhere.example.test/mcp',
    });
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'was changed or removed while it was being connected',
  );
  expect((await host.caller.mcp.list())[0]?.signIn).toBeNull();
  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

// A code that came back from another authorization server is never spent at this one (RFC 9207).
it('refuses a browser that comes back from another sign-in server', async () => {
  const { host, seen, secretStore, serverId } = await oauthHost({
    answersAs: 'https://elsewhere.example.test',
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'came back from another sign-in server',
  );
  expect(seen.tokenRequests).toEqual([]);
  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

it('refuses a second Connect while one is already waiting in the browser', async () => {
  const { opened, opens, openBrowser } = browserThatWaits();

  const { host, serverId, seen } = await oauthHost({
    openBrowser,
    consentLimitMs: 300_000,
  });

  const givenUp = new AbortController();
  const screen = host.createCaller({ signal: givenUp.signal });
  const waiting = screen.mcp.connect({ serverId });

  try {
    await opened;

    await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
      'A sign-in is already waiting in the browser',
    );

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
    await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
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

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    /could not be started: .* answered 400 \(invalid_client\)/u,
  );

  expect([...secretStore.entries]).toEqual([]);
}, 30_000);

it('says the server refused the sign-in, with the status it refused it with', async () => {
  const { host, secretStore, serverId } = await oauthHost({
    refusesExchange: true,
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'refused the sign-in (400)',
  );

  expect([...secretStore.entries]).toEqual([]);
  expect((await host.caller.mcp.list())[0]?.signIn).toBeNull();
}, 30_000);

it('says a server does not say how to sign in when it serves no metadata', async () => {
  const { host, seen, serverId } = await oauthHost({ announcesSignIn: false });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'does not say how to sign in',
  );

  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
}, 30_000);

it('says a server does not register clients when its metadata declares no registration', async () => {
  const { host, seen, serverId } = await oauthHost({ registersClients: false });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'does not register clients',
  );

  expect(seen.registrations).toEqual([]);
  expect(seen.authorize).toEqual([]);
}, 30_000);

it('writes down why a Connect failed, with the cause behind it', async () => {
  const { host, serverId } = await oauthHost({
    openBrowser: () =>
      Promise.reject(
        new Error('fetch failed', {
          cause: new Error('getaddrinfo ENOTFOUND'),
        }),
      ),
  });

  await expect(host.caller.mcp.connect({ serverId })).rejects.toThrow(
    'could not be started: fetch failed',
  );

  expect(readFileSync(join(host.home, 'logs', 'mcp.log'), 'utf8')).toMatch(
    /Connect to notes failed: .*fetch failed.*getaddrinfo ENOTFOUND/u,
  );
}, 30_000);
