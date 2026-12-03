import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import type { AppSocketClose } from '@repo/contracts/app-web-socket';
import { startConversationWork } from '@repo/engine/mocks/conversation-work';
import { expect, it, onTestFinished } from 'vitest';
import {
  endpointOf,
  nodeChannelPlatform,
  pairedNodeDevice,
} from '../../../../../mocks/node-channel-platform';
import { badWifi, slowNetwork } from '../../../../../mocks/slow-network';
import { channelServerUrl, createTRPCClient } from '../trpc/create-trpc-client';
import type { ByteSocket, OpenSocket } from './byte-socket';
import { createChannelTransport } from './channel-transport';

const graceMs = 15_000;
const screenshotBytes = 2_000_000;
const agentText = 'The Agent sent this while the App was disconnected.';

function interruptedChannel(open: OpenSocket) {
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
    socket.write = (bytes) => {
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
    disconnect: () => appSocket?.close(),
  };
}

it('reattaches the same Conversation while an upload and Feed catch-up share the link', async () => {
  const work = await startConversationWork([
    { prompt: 'Report progress', messages: [agentText] },
  ]);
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

  const form = new FormData();
  form.set(
    'file',
    new Blob([new Uint8Array(screenshotBytes)], { type: 'image/png' }),
    'screenshot.png',
  );
  const upload = phone.client.blob.upload.mutate(form);
  // Observe a rejection immediately if it happens before the reconnect completes.
  void upload.catch(() => undefined);
  await network.sendingUpload;

  const resume = Promise.withResolvers<void>();
  reconnectGate = resume.promise;
  const disconnectedAt = performance.now();
  network.disconnect();
  try {
    await pause(700);
    await host.caller.session.prompt({
      sessionId,
      prompt: [{ type: 'text', text: 'Report progress' }],
    });
    await expect.poll(work.turnEnds).toHaveLength(2);
  } finally {
    resume.resolve();
  }

  await reattached.promise;
  const reattachMs = performance.now() - disconnectedAt;
  expect(reattachMs).toBeLessThan(graceMs);
  await caughtUp.promise;
  await expect(upload).resolves.toMatchObject({ blobId: expect.any(String) });
  console.info(
    `Conversation reattached in ${Math.round(reattachMs)} ms with a 2 MB upload and Feed catch-up`,
  );

  await pause(
    Math.max(0, graceMs + 500 - (performance.now() - disconnectedAt)),
  );
  expect(await host.caller.conversation.status()).toMatchObject({
    conversation: { conversationId },
    ended: null,
  });
  await host.caller.conversation.hangUp({ sessionId });
  const event = { kind: 'socket-close' as const, ...(await closed.promise) };
  const input = { conversationId, events: [{ at: Date.now(), event }] };
  const report = `Conversation ${conversationId}: App diagnostic`;
  await host.caller.conversation.diagnostics(input);
  const readLog = () =>
    readFileSync(join(host.home, 'logs', 'conversation.log'), 'utf8');
  expect(readLog()).not.toContain(report);
  await phone.client.conversation.diagnostics.mutate(input);
  const log = readLog();
  expect(log).toContain(
    `${report} {"at":${input.events[0]?.at},"event":{"kind":"socket-close","code":1006`,
  );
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
}, 25_000);
