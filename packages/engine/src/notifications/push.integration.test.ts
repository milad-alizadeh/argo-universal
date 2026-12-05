import { scenarios } from '@repo/mocks/agent/scenarios';
import { expect, it, onTestFinished, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { connectAsDevice, keepDeviceApp } from '#mocks/engine-channel';
import { connectNotificationApp } from '#mocks/notification-app';

const pushUrl = 'https://exp.host/--/api/v2/push/send';
const testToken = 'ExpoPushToken[paired-test-iphone]';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

async function pairPhone(host: Host) {
  const ticket = (await host.caller.pairing.mint()).invite.ticket;
  return connectAsDevice(host, { ticket });
}

function observeExpo(
  response = () => Response.json({ data: { status: 'ok', id: 'expo-ticket' } }),
) {
  const send = vi.fn<typeof globalThis.fetch>(async () => response());
  const fetch = globalThis.fetch;
  vi.stubGlobal('fetch', (...args: Parameters<typeof globalThis.fetch>) =>
    args[0] === pushUrl ? send(...args) : fetch(...args),
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return send;
}

it('delivers a generic, routable Input request to an opted-in paired iPhone with its App closed', async () => {
  const host = await startAcpEngine(scenarios.elicitation);
  const { caller } = await pairPhone(host);
  const send = observeExpo();

  await caller.notifications.setPushRegistration.mutate({ token: testToken });
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Private QA prompt' }],
  });

  await expect.poll(() => send).toHaveBeenCalledTimes(1);
  const [, request] = send.mock.calls[0] ?? [];
  expect(JSON.parse(String(request?.body))).toMatchObject({
    to: testToken,
    title: 'Needs your input',
    data: {
      argoServerId: (await host.caller.devices.serverKey()).publicKey,
      argoSessionId: 'session-1',
      argoRequestId: expect.any(String),
    },
    sound: 'default',
  });
  expect(String(request?.body)).not.toContain('Private QA prompt');
});

it('keeps the Device showing a Feed quiet and alerts another opted-in Device', async () => {
  const host = await startAcpEngine(scenarios.elicitation);
  const viewing = await keepDeviceApp(await pairPhone(host));
  const other = await pairPhone(host);
  const send = observeExpo();
  onTestFinished(viewing.close);
  await viewing.caller.notifications.setPushRegistration.mutate({
    token: testToken,
  });
  await other.caller.notifications.setPushRegistration.mutate({
    token: 'ExpoPushToken[other-phone]',
  });

  const ready = Promise.withResolvers<void>();
  const subscription = viewing.caller.notifications.events.subscribe(
    { deliver: false },
    {
      onData: (event) => {
        if (event.type === 'ready') ready.resolve();
      },
      onError: ready.reject,
    },
  );
  onTestFinished(() => subscription.unsubscribe());
  await ready.promise;

  await viewing.caller.notifications.attention.mutate({
    sessionId: 'session-1',
  });
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'The other Device needs the alert' }],
  });

  await expect.poll(() => send).toHaveBeenCalledOnce();
  const [, init] = send.mock.calls[0] ?? [];
  expect(JSON.parse(String(init?.body))).toMatchObject({
    to: 'ExpoPushToken[other-phone]',
  });
});

it('drops a transient delivery retry when another Device resolves the exact request', async () => {
  const host = await startAcpEngine(scenarios.elicitation);
  const phone = await pairPhone(host);
  const send = observeExpo(() => new Response(undefined, { status: 503 }));
  const desktop = connectNotificationApp(host.url);
  await desktop.ready;
  await phone.caller.notifications.setPushRegistration.mutate({
    token: testToken,
  });

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Resolve this request before retry' }],
  });
  await expect.poll(() => send).toHaveBeenCalledOnce();
  const request = desktop.notifications[0];
  if (request?.kind !== 'input_requested')
    throw new Error('Expected an Input request');

  await host.caller.session.answerElicitation({
    sessionId: request.sessionId,
    requestId: request.requestId,
    action: 'decline',
  });

  // The production backoff is one second for the first retry. Observe beyond it.
  await new Promise<void>((resolve) => setTimeout(resolve, 1150));
  expect(send).toHaveBeenCalledOnce();
});

it('refuses a registration without a paired phone identity', async () => {
  const host = await startAcpEngine();
  const ticket = (await host.caller.pairing.mint()).invite.ticket;
  const { caller } = await connectAsDevice(host, { ticket, platform: 'macos' });

  await expect(
    caller.notifications.setPushRegistration.mutate({ token: testToken }),
  ).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
});
