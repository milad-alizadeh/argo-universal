import type { McpBrokerCall } from '@repo/contracts/mcp/broker';
import { expect, it } from 'vitest';
import { closeTestSession } from '#mocks/close-session';
import {
  bearer,
  brokerCaller,
  identityHost,
  openingAt,
  resumeSession,
  serverSignedInWith,
  startedSession,
} from '#mocks/mcp-identities';

const personal = 'personal-token';

const work = 'work-token';

// One call to the fixture endpoint's echo tool, as the broker passes it on.
const echo = (text: string): Pick<McpBrokerCall, 'tool' | 'arguments'> => ({
  tool: 'echo',
  arguments: { text },
});

/*
 * Another account must not arrive under a running Session: its calls stop rather than carrying on as someone else, and
 * the new account reaches the Agent when the Session opens again (#2621, ADR-0065).
 */
it('stops a running Session once another account is signed in, and hands that account to the resumed Session', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings, resumes, secretStore } = fixture;
  const { serverId, signInId } = await serverSignedInWith(fixture, personal);
  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await caller.mcp.callTool.mutate({
    server: serverId,
    ...echo('as Personal'),
  });

  const replacement = await host.caller.mcp.addSignIn({
    serverId,
    label: 'Work',
    token: work,
  });

  // One account at a time on this Server: the first is gone, with its token.
  expect(replacement.id).not.toBe(signInId);
  expect(await host.caller.mcp.list()).toMatchObject([
    { id: serverId, signIn: { id: replacement.id, label: 'Work' } },
  ]);
  expect([...secretStore.entries.values()]).toEqual([work]);

  await expect(
    caller.mcp.callTool.mutate({ server: serverId, ...echo('after') }),
  ).rejects.toThrow('connected as another account now; resume this Session');

  await resumeSession(host, created);
  const resumed = await brokerCaller(host, openingAt(resumes, 0));
  await resumed.mcp.callTool.mutate({ server: serverId, ...echo('as Work') });

  expect(endpoint.calls).toEqual([
    { ...echo('as Personal'), authorization: bearer(personal) },
    { ...echo('as Work'), authorization: bearer(work) },
  ]);
  await closeTestSession(host, created);
}, 60_000);

/*
 * A Session opened while the server had no sign-in was calling as nobody. Signing in gives it an identity it was never
 * told of, so it stops as it would for a change of account.
 */
it('stops a Session that was calling without a sign-in once the server gains one', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings } = fixture;

  const { id: serverId } = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));
  await caller.mcp.callTool.mutate({ server: serverId, ...echo('as nobody') });

  await host.caller.mcp.addSignIn({
    serverId,
    label: 'Personal',
    token: personal,
  });

  await expect(
    caller.mcp.callTool.mutate({ server: serverId, ...echo('after') }),
  ).rejects.toThrow('resume this Session');
  expect(endpoint.calls).toEqual([
    { ...echo('as nobody'), authorization: undefined },
  ]);
  await closeTestSession(host, created);
}, 60_000);
