import type { PairedServerEvent } from '@repo/contracts/operations/paired-servers';
import { currentPluginSurface } from '@repo/contracts/plugins/kit';
import { onTestFinished } from 'vitest';
import type { startAcpEngine } from './acp-engine';
import { connectAsDevice, keepDeviceApp } from './engine-channel';
import { connectNavigationApp } from './navigation-app';

type EngineFixture = Awaited<ReturnType<typeof startAcpEngine>>;

export type PairedRelay = {
  app: ReturnType<typeof connectNavigationApp>;
  paired: Awaited<ReturnType<typeof keepDeviceApp>>;
  relay: { unsubscribe: () => void };
  serverId: string;
};

// The desktop App on the local Server's Device, paired with `remote`: it answers the local relay by running each forwarded Operation there.
type PairedApp = PairedRelay['paired'];

// The remote Server's desktop App, paired and kept open for the test.
async function pairedApp(remote: EngineFixture): Promise<PairedApp> {
  const { invite } = await remote.caller.pairing.mint();

  const paired = await keepDeviceApp(
    await connectAsDevice(remote, { ticket: invite.ticket, platform: 'macos' }),
    'desktop',
  );

  onTestFinished(paired.close);

  return paired;
}

// Answers one relay event: `ready`, a request for another Server, or one this paired Server runs.
const responder =
  (
    { app, paired, serverId }: Omit<PairedRelay, 'relay'>,
    ready: PromiseWithResolvers<void>,
  ) =>
  async (event: PairedServerEvent): Promise<void> => {
    if (event.type === 'ready') return ready.resolve();

    const answer: Answer =
      event.request.type === 'run' && event.request.server !== serverId
        ? { ok: false, message: 'Paired Server is unavailable' }
        : await runOnPaired(event.request, serverId, paired);

    await app.client.operations.pairedReply.mutate({
      requestId: event.requestId,
      answer,
    });
  };

// The desktop App on the local Server's Device, paired with `remote`: it answers the local relay by running each forwarded Operation there.
export async function connectPairedRelay(
  localUrl: string,
  remote: EngineFixture,
): Promise<PairedRelay> {
  const paired = await pairedApp(remote);
  const { serverId } = await paired.caller.navigation.server.query();
  const app = connectNavigationApp(localUrl, currentPluginSurface('desktop'));

  await app.ready;
  const ready = Promise.withResolvers<void>();
  const respond = responder({ app, paired, serverId }, ready);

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

type Answer = Parameters<
  PairedRelay['app']['client']['operations']['pairedReply']['mutate']
>[0]['answer'];

// A refusal on the paired Server travels back as the App's answer, as the App's relay does.
async function runOnPaired(
  request: Extract<PairedServerEvent, { type: 'request' }>['request'],
  serverId: string,
  paired: PairedRelay['paired'],
): Promise<Answer> {
  if (request.type === 'list')
    return { ok: true, result: [{ id: serverId, name: 'Destination Server' }] };

  try {
    return {
      ok: true,
      result: await paired.caller.operations.runForwarded.mutate(
        request.operation,
      ),
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
