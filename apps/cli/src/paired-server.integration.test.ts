import { SessionNewOutput } from '@repo/contracts';
import type {
  PairedServerEvent,
  RemoteOutcome,
} from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { currentPluginSurface } from '@repo/contracts/plugins/kit';
import {
  emptySessionInput,
  startAcpEngine,
} from '@repo/engine/mocks/acp-engine';
import { waitForAcpSessionIdle } from '@repo/engine/mocks/acp-feed';
import {
  connectAsDevice,
  keepDeviceApp,
} from '@repo/engine/mocks/engine-channel';
import { connectNavigationApp } from '@repo/engine/mocks/navigation-app';
import { delegationJourney } from '@repo/engine/mocks/session-delegation';
import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';
import { runCli } from '../mocks/cli-process';
import { callMcp, connectMcp, mcpValue } from '../mocks/mcp-client';
import { publishCliAddress } from '../mocks/operations-cli';

const sessionNewOperation = 'session.new';

const sessionListOperation = 'session.list';

it('starts an Agent’s Session on the destination Server through the paired Connection', async () => {
  const local = await delegationJourney();
  const destinationAgent = 'destination-agent';
  const openings: { cwd: string }[] = [];

  const remote = await startAcpEngine(
    { steps: [], responses: { 'session/new': [{ requests: openings }] } },
    undefined,
    destinationAgent,
  );

  const { app, paired, relay, serverId } = await connectPairedRelay(
    local.host.url,
    remote,
  );

  publishCliAddress(local.host);
  const mcp = await connectMcp(local.host.home, local.caller.token);

  const run = runOver(mcp);

  await expect(run({ id: 'server.listPaired' })).resolves.toEqual([
    { id: serverId, name: 'Destination Server' },
  ]);

  const [destinationProject] = await remote.caller.project.list();
  const [originProject] = await local.host.caller.project.list();

  expect(destinationProject?.path).not.toBe(originProject?.path);
  expect(await local.host.caller.agent.list()).not.toContainEqual(
    expect.objectContaining({ id: destinationAgent }),
  );

  await expect(
    run({ id: 'agent.list', params: { server: serverId } }),
  ).resolves.toEqual(await paired.caller.agent.list.query());
  await expect(
    run({ id: 'project.list', params: { server: serverId } }),
  ).resolves.toEqual(await paired.caller.project.list.query());

  const { sessionId } = SessionNewOutput.parse(
    await run({
      id: sessionNewOperation,
      params: {
        ...emptySessionInput,
        agent: destinationAgent,
        server: serverId,
        prompt: [],
      },
    }),
  );

  await expect
    .poll(() =>
      run({
        id: sessionListOperation,
        params: { server: serverId },
      }),
    )
    .toMatchObject({
      sessions: [
        {
          sessionId,
          projectId: 'project-1',
          projectName: expect.any(String),
          agent: destinationAgent,
          pullRequest: null,
        },
      ],
    });
  await expect(
    run({
      id: sessionListOperation,
      params: { server: serverId, view: 'full' },
    }),
  ).resolves.toMatchObject({
    sessions: [
      expect.objectContaining({
        sessionId,
        agent: destinationAgent,
        checkout: expect.objectContaining({ type: expect.any(String) }),
      }),
    ],
  });
  await expectPairedStart(local, remote, { sessionId, serverId, run });
  expect(openings).toEqual([
    expect.objectContaining({ cwd: destinationProject?.path }),
  ]);
  expect(
    (await local.host.caller.session.list({})).sessions.map(
      (session) => session.sessionId,
    ),
  ).not.toContain(sessionId);

  const cli = await runCli(local.host.home, [
    'run',
    'session.feed',
    '--params',
    JSON.stringify({ sessionId, server: serverId }),
  ]);

  expect(cli).toMatchObject({ code: 0, stderr: '' });
  expect(JSON.parse(cli.stdout)).toMatchObject({ messages: expect.any(Array) });

  await expect(
    run({
      id: 'session.prompt',
      params: {
        sessionId,
        server: serverId,
        prompt: [{ type: 'text', text: 'Continue on the destination' }],
      },
    }),
  ).resolves.toMatchObject({ messageId: expect.any(String) });

  await expectPairedPolicies({ app, paired, relay, serverId }, remote);

  relay.unsubscribe();
  await expect.poll(() => run({ id: 'server.listPaired' })).toEqual([]);

  process.stdout.write(
    `Session ${local.caller.sessionId} on Server ${(await app.ready).serverId} started Session ${sessionId} on Server ${serverId}\n`,
  );
}, 30_000);

it('returns the destination Session ID while its Agent is still opening', async () => {
  const opening = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const prompted = Promise.withResolvers<void>();

  onTestFinished(() => release.resolve());

  const local = await delegationJourney();

  const remote = await startAcpEngine({
    steps: [],
    responses: {
      'session/new': [
        {
          received: { resolve: (): void => opening.resolve() },
          waitFor: release.promise,
        },
      ],
      'session/prompt': [
        { received: { resolve: (): void => prompted.resolve() } },
      ],
    },
  });

  const { serverId } = await connectPairedRelay(local.host.url, remote);

  publishCliAddress(local.host);
  const mcp = await connectMcp(local.host.home, local.caller.token);
  let reply: Json = null;

  const starting = callMcp(mcp, {
    id: sessionNewOperation,
    params: {
      ...emptySessionInput,
      server: serverId,
      prompt: [{ type: 'text', text: 'Run after the Agent opens' }],
    },
  }).then((response) => {
    reply = mcpValue(response);
  });

  await opening.promise;

  try {
    await expect
      .poll(() => reply)
      .toMatchObject({
        kind: 'result',
        result: { sessionId: expect.any(String) },
      });
  } finally {
    release.resolve();
    await starting;
  }

  await prompted.promise;
}, 30_000);

it('renames, archives and restores a Session on the destination Server', async () => {
  const local = await delegationJourney();
  const remote = await startAcpEngine();
  const { paired, serverId } = await connectPairedRelay(local.host.url, remote);

  publishCliAddress(local.host);
  const mcp = await connectMcp(local.host.home, local.caller.token);

  const run = runOver(mcp);

  const { sessionId } = await remote.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Finish before the archive' }],
  });

  await waitForAcpSessionIdle(remote, sessionId);

  await run({
    id: 'session.rename',
    params: { sessionId, title: 'Renamed from the starter', server: serverId },
  });
  await expect(remote.caller.session.get({ sessionId })).resolves.toMatchObject(
    { title: 'Renamed from the starter' },
  );

  await run({ id: 'session.archive', params: { sessionId, server: serverId } });
  await expect
    .poll(
      async () => (await remote.caller.session.get({ sessionId })).archivedAt,
    )
    .not.toBeNull();

  await run({
    id: 'session.unarchive',
    params: { sessionId, server: serverId },
  });
  await expect(remote.caller.session.get({ sessionId })).resolves.toMatchObject(
    { archivedAt: null },
  );

  await expect(
    paired.caller.operations.runForwarded.mutate({
      id: 'session.rename',
      caller: 'session',
      params: { title: 'No Session named' },
    }),
  ).rejects.toThrow('Pass the destination Server’s sessionId');
  await expect(
    paired.caller.operations.runForwarded.mutate({
      id: 'session.archive',
      caller: 'session',
      params: { sessionId, inspectCheckout: true },
    }),
  ).rejects.toThrow(
    'Checkout confirmation requires an authenticated App action',
  );
}, 30_000);

const starterText = 'Delegate to the paired Server';

const remoteExcerpt = 'Remote review complete. No findings.';

it('queues a destination Turn’s outcome in the starter once, even when the App’s Connection drops before it acknowledges', async () => {
  const starterGate = Promise.withResolvers<void>();
  const sourceGate = Promise.withResolvers<void>();

  onTestFinished(() => {
    starterGate.resolve();
    sourceGate.resolve();
  });

  const local = await delegationJourney({
    replies: [
      {
        prompt: starterText,
        steps: [{ type: 'gate', waitFor: starterGate.promise }],
      },
    ],
  });

  const remote = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        {
          steps: [
            { type: 'gate', waitFor: sourceGate.promise },
            {
              type: 'update',
              update: {
                sessionUpdate: 'agent_message_chunk',
                messageId: 'remote-review',
                content: { type: 'text', text: remoteExcerpt },
              },
            },
          ],
        },
      ],
    },
  });

  const { app, paired, serverId } = await connectPairedRelay(
    local.host.url,
    remote,
  );

  publishCliAddress(local.host);
  const mcp = await connectMcp(local.host.home, local.caller.token);
  const starterId = local.caller.sessionId;

  await local.host.caller.session.prompt({
    sessionId: starterId,
    prompt: [{ type: 'text', text: starterText }],
  });

  const { sessionId } = SessionNewOutput.parse(
    await runOver(mcp)({
      id: sessionNewOperation,
      params: {
        ...emptySessionInput,
        server: serverId,
        followThrough: true,
        prompt: [{ type: 'text', text: 'Review on the destination' }],
      },
    }),
  );

  // The first carrier hands the outcome over, then its Connection drops before it acknowledges.
  const firstOffer = Promise.withResolvers<RemoteOutcome[]>();

  const dropping = paired.caller.operations.remoteOutcomes.subscribe(
    undefined,
    { onData: (offered) => firstOffer.resolve(offered) },
  );

  sourceGate.resolve();
  const offered = await firstOffer.promise;

  dropping.unsubscribe();
  expect(offered).toMatchObject([
    {
      starterSessionId: starterId,
      outcome: { sourceSessionId: sessionId, excerpt: remoteExcerpt },
    },
  ]);

  // A Server the starter never delegated to cannot queue an outcome in it.
  await app.client.operations.acceptRemoteOutcomes.mutate({
    serverId: 'another-server',
    outcomes: offered.map((outcome) => ({ ...outcome, id: 'forged' })),
  });
  await app.client.operations.acceptRemoteOutcomes.mutate({
    serverId,
    outcomes: offered,
  });

  // The next subscription is offered the unacknowledged outcome again; handing it over twice queues it once.
  const carried = Promise.withResolvers<void>();

  const carrier = paired.caller.operations.remoteOutcomes.subscribe(undefined, {
    onData(again) {
      void app.client.operations.acceptRemoteOutcomes
        .mutate({ serverId, outcomes: again })
        .then(() =>
          paired.caller.operations.acknowledgeRemoteOutcomes.mutate({
            ids: again.map(({ id }) => id),
          }),
        )
        .then(carried.resolve, carried.reject);
    },
  });

  onTestFinished(() => carrier.unsubscribe());
  await carried.promise;

  await expect
    .poll(
      async () =>
        (await local.host.caller.session.get({ sessionId: starterId }))
          .promptQueue.items,
    )
    .toEqual([
      expect.objectContaining({
        sender: expect.objectContaining({
          sessionId,
          resultPreview: { title: expect.any(String), excerpt: remoteExcerpt },
        }),
      }),
    ]);

  starterGate.resolve();
  await expect
    .poll(async () => {
      const feed = await local.host.caller.feed.page({
        sessionId: starterId,
        direction: 'tail',
      });

      return feed.rows.filter(
        (row) =>
          row.sessionUpdate === 'prompt_message' &&
          row._meta.argo.sender.type === 'session' &&
          row._meta.argo.sender.delegatedResult,
      );
    })
    .toEqual([
      expect.objectContaining({
        content: [
          expect.objectContaining({
            text: expect.stringContaining(remoteExcerpt),
          }),
        ],
      }),
    ]);

  // Follow-through on a later Prompt reaches only a Session the same starter started there.
  await expect(
    paired.caller.operations.runForwarded.mutate({
      id: 'session.prompt',
      caller: 'session',
      starterSessionId: 'another-starter',
      starterTurnId: 'another-turn',
      params: {
        sessionId,
        followThrough: true,
        prompt: [{ type: 'text', text: 'Not yours to follow' }],
      },
    }),
  ).rejects.toThrow('delegating a Prompt to its own Started Session');

  process.stdout.write(
    `Session ${starterId} queued the outcome of Session ${sessionId} on Server ${serverId}\n`,
  );
}, 30_000);

// Runs an Operation over MCP and answers its result, failing the test on an error.
const runOver =
  (mcp: Awaited<ReturnType<typeof connectMcp>>) =>
  async (input: Record<string, Json>): Promise<Json> => {
    const response = await callMcp(mcp, input);

    expect(response.isError).not.toBe(true);

    return z.object({ result: z.json() }).parse(mcpValue(response)).result;
  };

type Started = {
  sessionId: string;
  serverId: string;
  run: (input: Record<string, Json>) => Promise<Json>;
};

async function expectPairedStart(
  {
    host,
    caller: { sessionId: starterId },
  }: Awaited<ReturnType<typeof delegationJourney>>,
  destination: EngineFixture,
  { sessionId, serverId, run }: Started,
): Promise<void> {
  expect(await destination.caller.session.get({ sessionId })).toMatchObject({
    startedBySessionId: starterId,
  });
  await expect(
    run({ id: 'session.get', params: { sessionId } }),
  ).resolves.toMatchObject({ startedBySessionId: starterId });
  await expect(
    run({ id: 'session.get', params: { sessionId, server: serverId } }),
  ).resolves.toMatchObject({ startedBySessionId: starterId });

  const feed = await host.caller.feed.page({
    sessionId: starterId,
    direction: 'tail',
  });

  expect(feed.rows).toContainEqual(
    expect.objectContaining({
      sessionUpdate: 'tool_call_update',
      name: sessionNewOperation,
      rawInput: expect.objectContaining({ server: serverId }),
      rawOutput: { sessionId },
    }),
  );
}

type EngineFixture = Awaited<ReturnType<typeof startAcpEngine>>;

type PairedRelay = {
  app: ReturnType<typeof connectNavigationApp>;
  paired: Awaited<ReturnType<typeof keepDeviceApp>>;
  relay: { unsubscribe: () => void };
  serverId: string;
};

async function connectPairedRelay(
  localUrl: string,
  remote: EngineFixture,
): Promise<PairedRelay> {
  const { invite } = await remote.caller.pairing.mint();

  const paired = await keepDeviceApp(
    await connectAsDevice(remote, { ticket: invite.ticket, platform: 'macos' }),
    'desktop',
  );

  onTestFinished(paired.close);

  const { serverId } = await paired.caller.navigation.server.query();

  const app = connectNavigationApp(localUrl, currentPluginSurface('desktop'));

  await app.ready;
  const ready = Promise.withResolvers<void>();

  const respond = async (event: PairedServerEvent): Promise<void> => {
    if (event.type === 'ready') return ready.resolve();

    if (event.request.type === 'run' && event.request.server !== serverId) {
      await app.client.operations.pairedReply.mutate({
        requestId: event.requestId,
        answer: { ok: false, message: 'Paired Server is unavailable' },
      });

      return;
    }

    const result =
      event.request.type === 'list'
        ? [{ id: serverId, name: 'Destination Server' }]
        : await paired.caller.operations.runForwarded.mutate(
            event.request.operation,
          );

    await app.client.operations.pairedReply.mutate({
      requestId: event.requestId,
      answer: { ok: true, result },
    });
  };

  const relay = app.client.operations.pairedRequests.subscribe(undefined, {
    onError: ready.reject,
    onData(event) {
      void respond(event).catch(ready.reject);
    },
  });

  onTestFinished(() => relay.unsubscribe());
  await ready.promise;

  return { app, paired, relay, serverId };
}

async function expectPairedPolicies(
  { app, paired }: PairedRelay,
  remote: EngineFixture,
): Promise<void> {
  await expect(
    paired.caller.operations.runForwarded.mutate({
      id: sessionNewOperation,
      caller: 'session',
      params: { ...emptySessionInput, followThrough: true },
    }),
  ).rejects.toThrow('Follow-through requires a running Session caller');
  await expect(
    app.client.operations.runForwarded.mutate({
      id: sessionListOperation,
      caller: 'session',
      params: { projectId: 'project-1' },
    }),
  ).rejects.toThrow('requires a live paired Connection');

  paired.close();
  await remote.caller.devices.unpair({ deviceId: paired.deviceId });
  await expect(
    connectAsDevice(remote, { deviceKey: paired.deviceKey }),
  ).rejects.toThrow('The Server refused this Device');
}
