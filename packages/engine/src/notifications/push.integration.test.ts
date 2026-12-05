import { NotificationPushRoute } from '@repo/contracts';
import { scenarios } from '@repo/mocks/agent/scenarios';
import { expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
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
  response: (init: RequestInit | undefined) => Response = () =>
    Response.json({ data: { status: 'ok', id: 'expo-ticket' } }),
) {
  const send = vi.fn<typeof globalThis.fetch>(async (_input, init) =>
    response(init),
  );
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
  const payload: unknown = JSON.parse(String(request?.body));
  expect(payload).toMatchObject({
    to: testToken,
    title: 'Needs your input',
    data: {
      argoServerId: (await host.caller.devices.serverKey()).publicKey,
      argoSessionId: 'session-1',
      argoRequestId: expect.any(String),
    },
    sound: 'default',
  });
  expect(
    NotificationPushRoute.safeParse(
      z.object({ data: z.unknown() }).parse(payload).data,
    ).success,
  ).toBe(true);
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

const otherToken = 'ExpoPushToken[other-phone]';
const replacementToken = 'ExpoPushToken[refreshed-phone]';

async function optedInPhone(
  host: Host,
  token: string,
): Promise<Awaited<ReturnType<typeof pairPhone>>> {
  const phone = await pairPhone(host);
  await phone.caller.notifications.setPushRegistration.mutate({ token });
  return phone;
}

const SentPush = z.object({
  to: z.string(),
  data: z.object({ argoRequestId: z.string() }),
});

const sentPush = (init: RequestInit | undefined): z.infer<typeof SentPush> =>
  SentPush.parse(JSON.parse(String(init?.body)));

const recipients = (send: ReturnType<typeof observeExpo>): string[] =>
  send.mock.calls.map(([, init]) => sentPush(init).to);

it.each(['refreshes', 'opts out', 'unpairs'] as const)(
  'keeps another Device eligible when a phone %s',
  async (change) => {
    const host = await startAcpEngine(scenarios.elicitation);
    const phone = await optedInPhone(host, testToken);
    await optedInPhone(host, otherToken);

    if (change === 'unpairs')
      await host.caller.devices.unpair({ deviceId: phone.deviceId });
    else
      await phone.caller.notifications.setPushRegistration.mutate({
        token: change === 'refreshes' ? replacementToken : null,
      });

    const send = observeExpo();
    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: 'Check both Device registrations' }],
    });

    await expect.poll(() => recipients(send)).toContain(otherToken);
    // The writer committed the changed registration before the request began.
    // Observe two send intervals to detect a second, stale recipient.
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    expect(recipients(send).sort()).toEqual(
      (change === 'refreshes'
        ? [otherToken, replacementToken]
        : [otherToken]
      ).sort(),
    );
  },
);

it('retires an Expo-rejected token and continues to alert the other Device', async () => {
  const host = await startAcpEngine(scenarios['successive-input']);
  await optedInPhone(host, testToken);
  await optedInPhone(host, otherToken);
  const desktop = connectNotificationApp(host.url);
  await desktop.ready;

  const send = observeExpo((init) =>
    Response.json({
      data:
        sentPush(init).to === testToken
          ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: 'other-ticket' },
    }),
  );

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Ask two distinct Questions' }],
  });
  await expect
    .poll(() => recipients(send).sort())
    .toEqual([otherToken, testToken].sort());

  const request = desktop.notifications[0];
  if (request?.kind !== 'input_requested')
    throw new Error('Expected an Input request');
  await host.caller.session.answerElicitation({
    sessionId: request.sessionId,
    requestId: request.requestId,
    action: 'decline',
  });

  await expect.poll(() => recipients(send).slice(2)).toContain(otherToken);
  await new Promise<void>((resolve) => setTimeout(resolve, 100));
  expect(recipients(send).slice(2)).toEqual([otherToken]);

  const requests = send.mock.calls.map(
    ([, init]) => sentPush(init).data.argoRequestId,
  );
  expect(requests[0]).toBe(requests[1]);
  expect(requests[2]).not.toBe(requests[1]);
  expect(JSON.stringify(await host.caller.devices.list())).not.toContain(
    otherToken,
  );
});
