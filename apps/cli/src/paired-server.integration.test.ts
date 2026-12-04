import { SessionNewOutput } from '@repo/contracts';
import type { PairedServerEvent } from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { currentPluginSurface } from '@repo/contracts/plugins/kit';
import {
  emptySessionInput,
  startAcpEngine,
} from '@repo/engine/mocks/acp-engine';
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

it('starts an Agent’s Session on the destination Server through the paired Connection', async () => {
  const local = await delegationJourney();
  const remote = await startAcpEngine();
  const { invite } = await remote.caller.pairing.mint();

  const paired = await keepDeviceApp(
    await connectAsDevice(remote, { ticket: invite.ticket, platform: 'macos' }),
    'desktop',
  );

  onTestFinished(paired.close);

  const { serverId } = await paired.caller.navigation.server.query();

  const app = connectNavigationApp(
    local.host.url,
    currentPluginSurface('desktop'),
  );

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

  publishCliAddress(local.host);
  const mcp = await connectMcp(local.host.home, local.caller.token);

  const run = async (input: Record<string, Json>): Promise<Json> => {
    const response = await callMcp(mcp, input);
    expect(response.isError).not.toBe(true);

    return z.object({ result: z.json() }).parse(mcpValue(response)).result;
  };

  await expect(run({ id: 'server.listPaired' })).resolves.toEqual([
    { id: serverId, name: 'Destination Server' },
  ]);

  const { sessionId } = SessionNewOutput.parse(
    await run({
      id: 'session.new',
      params: {
        ...emptySessionInput,
        server: serverId,
        prompt: [{ type: 'text', text: 'Started through MCP' }],
      },
    }),
  );

  await expect(
    run({
      id: 'session.list',
      params: { projectId: 'project-1', server: serverId },
    }),
  ).resolves.toMatchObject({ sessions: [{ sessionId }] });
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

  await expect(
    paired.caller.operations.runForwarded.mutate({
      id: 'session.new',
      caller: 'session',
      params: { ...emptySessionInput, followThrough: true },
    }),
  ).rejects.toThrow('Follow-through requires Sessions on one Server');
  await expect(
    app.client.operations.runForwarded.mutate({
      id: 'session.list',
      caller: 'session',
      params: { projectId: 'project-1' },
    }),
  ).rejects.toThrow('requires a live paired Connection');

  paired.close();
  await remote.caller.devices.unpair({ deviceId: paired.deviceId });
  await expect(
    connectAsDevice(remote, { deviceKey: paired.deviceKey }),
  ).rejects.toThrow();

  relay.unsubscribe();
  await expect.poll(() => run({ id: 'server.listPaired' })).toEqual([]);

  process.stdout.write(
    `Session ${local.caller.sessionId} on Server ${(await app.ready).serverId} started Session ${sessionId} on Server ${serverId}\n`,
  );
}, 30_000);
