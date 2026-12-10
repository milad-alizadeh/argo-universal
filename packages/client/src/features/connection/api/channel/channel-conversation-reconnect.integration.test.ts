import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import type { BlobRef } from '@repo/contracts';
import type { AppSocketClose } from '@repo/contracts/app-web-socket';
import {
  startConversationWork,
  type ConversationWork,
} from '@repo/engine/mocks/conversation-work';
import { expect, it, onTestFinished } from 'vitest';
import {
  endpointOf,
  nodeChannelPlatform,
  pairedNodeDevice,
} from '../../../../../mocks/node-channel-platform';
import { phoneOn } from '../../../../../mocks/slow-channel-client';
import { badWifi, slowNetwork } from '../../../../../mocks/slow-network';
import {
  channelServerUrl,
  createTRPCClient,
  type ServerClient,
} from '../trpc/create-trpc-client';
import type { ByteSocket, OpenSocket } from './byte-socket';
import { createChannelTransport } from './channel-transport';

const graceMs = 15_000;

const screenshotBytes = 2_000_000;

const agentText = 'The Agent sent this while the App was disconnected.';

const readLog = (home: string): string =>
  readFileSync(join(home, 'logs', 'conversation.log'), 'utf8');

interface InterruptedChannel {
  openSocket: OpenSocket;
  sendingUpload: Promise<void>;
  disconnect: () => void;
}

function interruptedChannel(open: OpenSocket): InterruptedChannel {
  let appSocket: ByteSocket | undefined;
  let opened = 0;
  const sendingUpload = Promise.withResolvers<void>();

  const slowOpen = slowNetwork(async (address, headers) => {
    const socket = await open(address, headers);
    appSocket ??= socket;

    return socket;
  }, badWifi);

  const openSocket: OpenSocket = async (address, headers) => {
    const index = ++opened;
    const socket = await slowOpen(address, headers);

    if (index !== 2) return socket;

    const write = socket.write.bind(socket);
    let sent = 0;
    socket.write = (bytes): void => {
      write(bytes);
      sent += bytes.length;
      // Pass the handshake and request headers before interrupting the App.

      if (sent >= 64_000) sendingUpload.resolve();
    };

    return socket;
  };

  return {
    openSocket,
    sendingUpload: sendingUpload.promise,
    disconnect: (): void => appSocket?.close(),
  };
}

async function watchConversation(
  phone: ServerClient,
  conversationId: string,
): Promise<{ returned: Promise<void> }> {
  const original = phone.webSocketClient.connection?.ws;
  const watching = Promise.withResolvers<void>();
  const reattached = Promise.withResolvers<void>();

  const updates = phone.client.conversation.updates.subscribe(undefined, {
    onData: ({ conversation }) => {
      if (conversation?.conversationId !== conversationId) return;

      if (phone.webSocketClient.connection?.ws === original) watching.resolve();
      else reattached.resolve();
    },
  });

  onTestFinished(() => updates.unsubscribe());
  await watching.promise;

  return { returned: reattached.promise };
}

async function watchFeed(
  phone: Pick<ServerClient, 'client'>,
  sessionId: string,
): Promise<{ caughtUp: Promise<void> }> {
  const page = await phone.client.feed.page.query({
    sessionId,
    direction: 'tail',
  });

  const subscribed = Promise.withResolvers<void>();
  const caughtUp = Promise.withResolvers<void>();

  const feed = phone.client.feed.subscribe.subscribe(
    { sessionId, after: { epoch: page.epoch, revision: page.maxRevision } },
    {
      onData: (received) => {
        const event = 'type' in received ? received : received.data;

        if (event.type === 'snapshot') subscribed.resolve();

        if (JSON.stringify(event).includes(agentText)) caughtUp.resolve();
      },
    },
  );

  onTestFinished(() => feed.unsubscribe());
  await subscribed.promise;

  return { caughtUp: caughtUp.promise };
}

function uploadScreenshot(
  phone: Pick<ServerClient, 'client'>,
): Promise<BlobRef> {
  const form = new FormData();
  form.set(
    'file',
    new Blob([new Uint8Array(screenshotBytes)], { type: 'image/png' }),
    'screenshot.png',
  );
  const upload = phone.client.blob.upload.mutate(form);
  // Observe a rejection immediately if it happens before the reconnect completes.
  void upload.catch(() => {});

  return upload;
}

function expectReattachLog(
  log: string,
  conversationId: string,
  reattachMs: number,
): void {
  expect(log).toContain(
    `Conversation ${conversationId}: App reconnect grace started (15000 ms)`,
  );
  expect(log).toMatch(
    new RegExp(
      `Conversation ${conversationId}: App connection closed .*"code":1006`,
    ),
  );
  expect(log).toContain(
    `Conversation ${conversationId}: App reconnect grace ended: reattached`,
  );

  console.info(
    `Conversation reattached in ${Math.round(reattachMs)} ms with a 2 MB upload and Feed catch-up`,
  );
}

async function generateTraffic(work: ConversationWork): Promise<void> {
  await pause(700);
  await work.host.caller.session.prompt({
    sessionId: work.sessionId,
    prompt: [{ type: 'text', text: 'Report progress' }],
  });
  await expect.poll(work.turnEnds).toHaveLength(2);
}

it('reattaches the same Conversation while an upload and Feed catch-up share the link', async () => {
  const work = await startConversationWork(
    [{ prompt: 'Report progress', messages: [agentText] }],
    { reconnectGraceMs: graceMs },
  );

  const { host, sessionId } = work;
  const platform = nodeChannelPlatform(await pairedNodeDevice(host));
  const endpoint = await endpointOf(host);
  const network = interruptedChannel(platform.openSocket);

  const channel = createChannelTransport(
    { address: endpoint, serverPublicKey: endpoint.serverPublicKey },
    { ...platform, openSocket: network.openSocket },
  );

  let reconnectGate = Promise.resolve();
  const closed = Promise.withResolvers<AppSocketClose>();

  const phone = createTRPCClient(channelServerUrl, () => reconnectGate, {
    channel,
    onClose: closed.resolve,
  });

  onTestFinished(phone.close);

  const { conversationId } = await phone.client.conversation.start.mutate({
    sessionId,
    offer: 'offer-sdp',
  });

  work.provider.call.connect();

  const { returned } = await watchConversation(phone, conversationId);
  const { caughtUp } = await watchFeed(phone, sessionId);
  const upload = uploadScreenshot(phone);
  await network.sendingUpload;

  const resume = Promise.withResolvers<void>();
  reconnectGate = resume.promise;
  const disconnectedAt = performance.now();
  network.disconnect();

  await generateTraffic(work).finally(resume.resolve);

  await returned;
  const reattachMs = performance.now() - disconnectedAt;
  expect(reattachMs).toBeLessThan(graceMs);
  await caughtUp;
  await expect(upload).resolves.toMatchObject({ blobId: expect.any(String) });

  await pause(
    Math.max(0, graceMs + 500 - (performance.now() - disconnectedAt)),
  );
  expect(await host.caller.conversation.status()).toMatchObject({
    conversation: { conversationId },
    ended: null,
  });
  expect(await closed.promise).toMatchObject({ code: 1006 });
  expectReattachLog(readLog(host.home), conversationId, reattachMs);
}, 25_000);

it('accepts a late diagnostic only from the App that placed the Conversation', async () => {
  const { host, sessionId, provider } = await startConversationWork([]);
  const owner = await phoneOn(host);
  onTestFinished(owner.close);
  const other = await phoneOn(host);
  onTestFinished(other.close);

  const { conversationId } = await owner.client.conversation.start.mutate({
    sessionId,
    offer: 'offer-sdp',
  });

  provider.call.connect();
  await host.caller.conversation.hangUp({ sessionId });

  const at = Date.now();
  const event = { kind: 'ice' as const, state: 'disconnected' };
  const input = { conversationId, events: [{ at, event }] };
  const report = `Conversation ${conversationId}: App diagnostic`;
  await other.client.conversation.diagnostics.mutate(input);
  expect(readLog(host.home)).not.toContain(report);
  await owner.client.conversation.diagnostics.mutate(input);
  expect(readLog(host.home)).toContain(
    `${report} ${JSON.stringify({ at, event })}`,
  );
});

it('recovers a live Conversation across a 1006 close and network switch when LAN blackholes and Tailscale answers', async () => {
  const work = await startConversationWork([], { reconnectGraceMs: 10_000 });
  const { host, sessionId } = work;
  const platform = nodeChannelPlatform(await pairedNodeDevice(host));
  const endpoint = await endpointOf(host);

  const lanAddress = { host: `192.168.68.${100}`, port: endpoint.port };
  const tailscaleAddress = { host: `100.67.248.${59}`, port: endpoint.port };
  let lanDead = false;
  const openSockets: ByteSocket[] = [];
  const hostsTriedAfterSwitch: string[] = [];

  const openSocket: OpenSocket = async (address, headers) => {
    if (lanDead) hostsTriedAfterSwitch.push(address.host);

    if (address.host === lanAddress.host && lanDead)
      return new Promise<ByteSocket>(() => {});

    const socket = await platform.openSocket(endpoint, headers);
    openSockets.push(socket);

    return socket;
  };

  const channel = createChannelTransport(
    {
      address: lanAddress,
      others: [tailscaleAddress],
      serverPublicKey: endpoint.serverPublicKey,
    },
    { ...platform, openSocket },
  );

  let reconnectGate = Promise.resolve();
  const closed = Promise.withResolvers<AppSocketClose>();

  const phone = createTRPCClient(channelServerUrl, () => reconnectGate, {
    channel,
    onClose: (report) => {
      if (report.code === 1006) channel.resetRoute?.();
      closed.resolve(report);
    },
  });

  onTestFinished(phone.close);

  const { conversationId } = await phone.client.conversation.start.mutate({
    sessionId,
    offer: 'offer-sdp',
  });

  work.provider.call.connect();
  const { returned } = await watchConversation(phone, conversationId);

  // Simulate walking off home Wi-Fi onto cellular: LAN starts blackholing, network path switches, socket drops with 1006.
  const resume = Promise.withResolvers<void>();
  reconnectGate = resume.promise;
  lanDead = true;
  channel.resetRoute?.();

  for (const socket of openSockets.splice(0)) socket.close();

  await expect
    .poll(() => {
      try {
        return readLog(host.home);
      } catch {
        return '';
      }
    })
    .toContain(
      `Conversation ${conversationId}: App reconnect grace started (10000 ms)`,
    )
    .finally(resume.resolve);
  await returned;
  expect(hostsTriedAfterSwitch).toContain(tailscaleAddress.host);
  expect(await closed.promise).toMatchObject({ code: 1006 });

  expect(await host.caller.conversation.status()).toMatchObject({
    conversation: { conversationId },
    ended: null,
  });

  expect(readLog(host.home)).toContain(
    `Conversation ${conversationId}: App reconnect grace ended: reattached`,
  );
}, 15_000);
