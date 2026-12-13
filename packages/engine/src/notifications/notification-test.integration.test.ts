import { scenarios } from '@repo/mocks/agent/scenarios';
import { expect, it, onTestFinished, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { connectAsDevice } from '#mocks/engine-channel';
import {
  connectNotificationApp,
  startNotificationEngine,
} from '#mocks/notification-app';

const sendUrl = 'https://exp.host/--/api/v2/push/send';

const receiptsUrl = 'https://exp.host/--/api/v2/push/getReceipts';

const phoneToken = 'ExpoPushToken[paired-test-iphone]';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

// Answers Expo's send and receipt calls; every other request goes out as it would.
function answerExpo(
  send: () => Response,
  receipt: () => Response = (): Response =>
    Response.json({ data: { 'expo-ticket': { status: 'ok' } } }),
): void {
  const fetch = globalThis.fetch;
  vi.stubGlobal('fetch', (...args: Parameters<typeof globalThis.fetch>) => {
    if (args[0] === sendUrl) return Promise.resolve(send());

    if (args[0] === receiptsUrl) return Promise.resolve(receipt());

    return fetch(...args);
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

async function registeredPhone(host: Host): Promise<string> {
  const ticket = (await host.caller.pairing.mint()).invite.ticket;
  const phone = await connectAsDevice(host, { ticket });
  await phone.caller.notifications.setPushRegistration.mutate({
    token: phoneToken,
    badgeEnabled: false,
  });

  return phone.deviceId;
}

it('reports why Expo refused a test push to a registered iPhone, with the fix for missing credentials', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const deviceId = await registeredPhone(host);
  answerExpo(() =>
    Response.json({
      data: { status: 'error', details: { error: 'InvalidCredentials' } },
    }),
  );

  const result = await host.caller.notifications.test({});

  expect(result.devices).toContainEqual(
    expect.objectContaining({
      deviceId,
      via: 'expo',
      outcome: 'refused',
      detail: expect.stringContaining('InvalidCredentials'),
    }),
  );
  expect(
    result.devices.find((entry) => entry.deviceId === deviceId)?.detail,
  ).toContain('eas credentials');
});

it('reports a test push Apple took as delivered, with Expo’s ticket', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const deviceId = await registeredPhone(host);
  answerExpo(() =>
    Response.json({ data: { status: 'ok', id: 'expo-ticket' } }),
  );

  const result = await host.caller.notifications.test({});

  expect(result.devices).toContainEqual(
    expect.objectContaining({
      deviceId,
      via: 'expo',
      outcome: 'delivered',
      detail: expect.stringContaining('expo-ticket'),
    }),
  );
}, 15_000);

it('tells a paired phone with no push token from one that has one', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const ticket = (await host.caller.pairing.mint()).invite.ticket;
  const phone = await connectAsDevice(host, { ticket });

  const result = await host.caller.notifications.test({});

  expect(result.devices).toContainEqual(
    expect.objectContaining({
      deviceId: phone.deviceId,
      via: 'none',
      outcome: 'no_push_token',
    }),
  );
});

it('sends a desktop App a test alert and reports the system’s answer', async () => {
  const host = await startNotificationEngine();
  const app = connectNotificationApp(host.url);
  await app.ready;

  const shown = host.caller.notifications.test({});
  await expect.poll(() => app.tests).toHaveLength(1);
  const test = app.tests[0];

  if (!test) throw new Error('Expected a test alert');
  await app.client.notifications.acknowledge.mutate({
    id: test.id,
    failure: 'Notifications are not allowed for this application',
  });

  expect((await shown).devices).toContainEqual(
    expect.objectContaining({
      via: 'app',
      outcome: 'refused',
      detail: 'Notifications are not allowed for this application',
    }),
  );
  expect(app.notifications).toEqual([]);
});

it('reports a desktop App connected with notifications off without sending it an alert', async () => {
  const host = await startNotificationEngine();
  const app = connectNotificationApp(host.url, false);
  await app.ready;

  const result = await host.caller.notifications.test({});

  expect(result.devices).toContainEqual(
    expect.objectContaining({ via: 'none', outcome: 'notifications_off' }),
  );
  expect(app.tests).toEqual([]);
});
