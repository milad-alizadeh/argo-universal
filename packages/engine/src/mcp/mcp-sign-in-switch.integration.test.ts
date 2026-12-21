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
  resumeSession,
  serverSignedInAs,
  startedSession,
} from '#mocks/mcp-identities';
import { addOtherProject } from '#mocks/session-access';

const firstProject = 'project-1';

const asPersonal = 'as Personal';

const asWork = 'as Work';

const personal = 'personal-token';

const work = 'work-token';

// One call to the fixture endpoint's echo tool, as the broker passes it on.
const echo = (text: string): Pick<McpBrokerCall, 'tool' | 'arguments'> => ({
  tool: 'echo',
  arguments: { text },
});

/*
 * Switching identity must not happen under a running Session: its calls stop rather than carrying on as someone
 * else, and the Project's new choice reaches the Agent when the Session opens again (#2621, ADR-0065).
 */
it('stops a running Session once its Project switches sign-in, and hands the replacement to the resumed Session', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings, resumes } = fixture;

  const server = await serverSignedInAs(fixture, {
    Personal: personal,
    Work: work,
  });

  await host.caller.mcp.enable({
    projectId: firstProject,
    serverId: server.serverId,
    signInId: requireSignIn(server, 'Personal'),
  });

  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asPersonal),
  });

  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
  ]);

  await host.caller.mcp.selectSignIn({
    projectId: firstProject,
    serverId: server.serverId,
    signInId: requireSignIn(server, 'Work'),
  });

  await expect(
    caller.mcp.callTool.mutate({
      server: server.serverId,
      ...echo('after the switch'),
    }),
  ).rejects.toThrow('resume');
  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
  ]);

  await resumeSession(host, created);
  const resumed = await brokerCaller(host, openingAt(resumes, 0));

  await resumed.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asWork),
  });

  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
    { ...echo(asWork), authorization: bearer(work) },
  ]);
  await closeTestSession(host, created);
}, 60_000);

/*
 * Two Projects may work as one identity on purpose, and a sign-in added for a third Project changes neither of
 * their selections nor what their open Sessions call as (#2621).
 */
it('lets two Projects share one sign-in, which adding another sign-in leaves selected', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings } = fixture;
  const server = await serverSignedInAs(fixture, { Personal: personal });
  const other = await addOtherProject(host);
  const signInId = requireSignIn(server, 'Personal');

  for (const projectId of [firstProject, other])
    await host.caller.mcp.enable({
      projectId,
      serverId: server.serverId,
      signInId,
    });

  const created = await startedSession(host);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: other,
  });

  const caller = await brokerCaller(host, openingAt(openings, 0));
  const otherCaller = await brokerCaller(host, openingAt(openings, 1));

  await caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('from the first Project'),
  });

  await host.caller.mcp.addSignIn({
    serverId: server.serverId,
    label: 'Work',
    token: work,
  });

  await otherCaller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('from the other Project'),
  });

  expect(endpoint.calls).toEqual([
    { ...echo('from the first Project'), authorization: bearer(personal) },
    { ...echo('from the other Project'), authorization: bearer(personal) },
  ]);
  expect(
    await host.caller.mcp.listForProject({ projectId: other }),
  ).toMatchObject([{ id: server.serverId, signInId, signInLabel: 'Personal' }]);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 60_000);

/*
 * Two Projects may work on one server as two identities at the same time. Each Session is answered over the
 * connection opened for the sign-in its own Project selected, so neither ever presents the other's credential to
 * the endpoint, whichever of them called first (#2619, #2621).
 */
it('answers two Projects on one server over their own identities, never each other’s', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings } = fixture;

  const server = await serverSignedInAs(fixture, {
    Personal: personal,
    Work: work,
  });

  const other = await addOtherProject(host);

  for (const [projectId, label] of [
    [firstProject, 'Personal'],
    [other, 'Work'],
  ] as const)
    await host.caller.mcp.enable({
      projectId,
      serverId: server.serverId,
      signInId: requireSignIn(server, label),
    });

  const created = await startedSession(host);

  const elsewhere = await host.caller.session.new({
    ...emptySessionInput,
    projectId: other,
  });

  const caller = await brokerCaller(host, openingAt(openings, 0));
  const otherCaller = await brokerCaller(host, openingAt(openings, 1));

  await caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asPersonal),
  });

  await otherCaller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo(asWork),
  });

  // Called again once the other identity has a connection of its own, which this one must not be answered over.
  await caller.mcp.callTool.mutate({
    server: server.serverId,
    ...echo('as Personal again'),
  });

  expect(endpoint.calls).toEqual([
    { ...echo(asPersonal), authorization: bearer(personal) },
    { ...echo(asWork), authorization: bearer(work) },
    { ...echo('as Personal again'), authorization: bearer(personal) },
  ]);
  await closeTestSession(host, created);
  await closeTestSession(host, elsewhere);
}, 60_000);

/*
 * A Project that enabled a server before it had any sign-in keeps working under no credential, however many
 * sign-ins the server gains afterwards: an addition is aimed at no Project, and "adding another preserves existing
 * selections" covers the selection of nothing too (#2614 story 14, ADR-0065).
 *
 * What the Project is told it has must keep matching what its calls do: the row still reads enabled, the Agent is
 * still handed the entry, and the call still goes through unauthenticated rather than failing at call time.
 */
it('keeps a Project that enabled a server with no sign-in working once the server gains one', async () => {
  const fixture = await identityHost();
  const { host, endpoint, openings } = fixture;

  const added = await host.caller.mcp.add({
    name: 'notes',
    kind: 'https',
    url: endpoint.url,
  });

  await host.caller.mcp.enable({
    projectId: firstProject,
    serverId: added.id,
  });

  const created = await startedSession(host);
  const caller = await brokerCaller(host, openingAt(openings, 0));

  await caller.mcp.callTool.mutate({
    server: added.id,
    ...echo('before any sign-in'),
  });

  await host.caller.mcp.addSignIn({
    serverId: added.id,
    label: 'Personal',
    token: personal,
  });

  await caller.mcp.callTool.mutate({
    server: added.id,
    ...echo('after the first sign-in'),
  });

  expect(endpoint.calls).toEqual([
    { ...echo('before any sign-in'), authorization: undefined },
    { ...echo('after the first sign-in'), authorization: undefined },
  ]);
  expect(
    await host.caller.mcp.listForProject({ projectId: firstProject }),
  ).toMatchObject([
    { id: added.id, enabled: true, signInId: null, failure: null },
  ]);
  expect(await caller.mcp.tools.query({ server: added.id })).toMatchObject({
    name: 'notes',
  });
  await closeTestSession(host, created);
}, 60_000);
