import { NotificationPushRoute } from '@repo/contracts';
import { scenarios } from '@repo/mocks/agent/scenarios';
import { expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';
import { startAcpEngine } from '#mocks/acp-engine';
import { offer } from '#mocks/conversation-engine';
import { connectAsDevice, keepDeviceApp } from '#mocks/engine-channel';
import { readThrough } from '#mocks/feed-stream-reading';
import { connectNotificationApp } from '#mocks/notification-app';
import { plain } from '#mocks/plain-feed';
import { FakeConversationProvider } from '../conversation/fake-provider';

const pushUrl = 'https://exp.host/--/api/v2/push/send';

const testToken = 'ExpoPushToken[paired-test-iphone]';

const otherToken = 'ExpoPushToken[other-phone]';

const shownReply = 'shown reply';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

type ExpoObserver = ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

const pushBody = (request: RequestInit | undefined): string =>
  z.string().parse(request?.body);

const sharedReply = 'The shared fixture completed this Turn.';

const providerUnavailable = 503;

async function pairPhone(host: Host): ReturnType<typeof connectAsDevice> {
  const ticket = (await host.caller.pairing.mint()).invite.ticket;

  return connectAsDevice(host, { ticket });
}

function observeExpo(
  response: (init: RequestInit | undefined) => Response = (): Response =>
    Response.json({ data: { status: 'ok', id: 'expo-ticket' } }),
): ExpoObserver {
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

  await caller.notifications.setPushRegistration.mutate({
    token: testToken,
    badgeEnabled: false,
  });
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Private QA prompt' }],
  });

  await expect.poll(() => send).toHaveBeenCalledTimes(1);
  const [, request] = send.mock.calls[0] ?? [];
  const payload: unknown = JSON.parse(pushBody(request));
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
  expect(pushBody(request)).not.toContain('Private QA prompt');
});

const BadgeMessage = z.looseObject({ badge: z.int(), to: z.string() });

function badgeOnlyMessages(send: ExpoObserver): z.infer<typeof BadgeMessage>[] {
  return send.mock.calls.flatMap(([, init]) => {
    const message = BadgeMessage.safeParse(JSON.parse(pushBody(init)));

    return message.success ? [message.data] : [];
  });
}

it('sends silent absolute badge updates including zero to a closed iPhone with one Server', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const phone = await pairPhone(host);
  const viewing = await pairPhone(host);
  const send = observeExpo();
  const registration = { token: testToken, badgeEnabled: true };
  await phone.caller.notifications.setPushRegistration.mutate(registration);

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Complete work for the badge' }],
  });

  await expect
    .poll(() => badgeOnlyMessages(send).at(-1))
    .toMatchObject({
      badge: 1,
      to: testToken,
    });
  const positive = badgeOnlyMessages(send).at(-1);
  expect(positive).not.toHaveProperty('title');
  expect(positive).not.toHaveProperty('sound');
  expect(positive).not.toHaveProperty('data');

  const { rows } = await viewing.caller.feed.page.query({
    sessionId: 'session-1',
    direction: 'tail',
  });

  const reply = rows.findLast((row) => row.sessionUpdate === 'agent_message');

  if (!reply) throw new Error('Expected a committed Agent reply');
  await viewing.caller.session.markSeen.mutate({
    sessionId: 'session-1',
    revision: reply.revision,
  });
  await expect
    .poll(() => badgeOnlyMessages(send).at(-1))
    .toMatchObject({
      badge: 0,
      to: testToken,
    });
});

it('drops a badge retry after the iPhone switches to multiple Servers but keeps alerts', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const phone = await pairPhone(host);

  const send = observeExpo((init) => {
    if (pushBody(init).includes('"badge":1'))
      return new Response(undefined, { status: providerUnavailable });

    return Response.json({ data: { status: 'ok', id: 'expo-ticket' } });
  });

  const oneServer = { token: testToken, badgeEnabled: true };
  await phone.caller.notifications.setPushRegistration.mutate(oneServer);
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Read later on a single Server' }],
  });
  await expect.poll(() => badgeOnlyMessages(send).at(-1)?.badge).toBe(1);
  const badgeAttemptsBeforePairing = badgeOnlyMessages(send);
  const severalServers = { token: testToken, badgeEnabled: false };
  await phone.caller.notifications.setPushRegistration.mutate(severalServers);

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Read later across Servers' }],
  });
  await expect
    .poll(() =>
      send.mock.calls.filter(([, init]) =>
        pushBody(init).includes('Session finished'),
      ),
    )
    .toHaveLength(2);
  // Observe past the first retry's one-second backoff.
  await new Promise<void>((resolve) => setTimeout(resolve, 1150));
  expect(badgeOnlyMessages(send)).toEqual(badgeAttemptsBeforePairing);
});

it('delivers a silent completion for an Unread Turn to a closed opted-in phone', async () => {
  const host = await startAcpEngine(scenarios.reply);
  const phone = await pairPhone(host);
  await phone.caller.notifications.setPushRegistration.mutate({
    token: testToken,
    badgeEnabled: false,
  });
  const send = observeExpo();

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Private completion prompt' }],
  });

  await expect.poll(() => send).toHaveBeenCalledOnce();
  const [, init] = send.mock.calls[0] ?? [];
  const payload: unknown = JSON.parse(pushBody(init));
  expect(payload).toMatchObject({
    to: testToken,
    title: 'Session finished',
    channelId: 'turn-completions',
    data: {
      argoServerId: (await host.caller.devices.serverKey()).publicKey,
      argoSessionId: 'session-1',
    },
  });
  expect(payload).not.toHaveProperty('sound');
  expect(payload).not.toHaveProperty('data.argoRequestId');
  expect(pushBody(init)).not.toContain('Private completion prompt');
});

it('keeps completions for the same Session id on two Servers separate', async () => {
  const first = await startAcpEngine(scenarios.reply);
  const second = await startAcpEngine(scenarios.reply);
  const send = observeExpo();

  for (const host of [first, second]) {
    await optedInPhone(host, testToken);
    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: 'A completion from my Server' }],
    });
  }

  await expect.poll(() => send).toHaveBeenCalledTimes(2);

  const routes = send.mock.calls.map(
    ([, init]) =>
      z
        .object({ data: NotificationPushRoute })
        .parse(JSON.parse(pushBody(init))).data,
  );

  expect(routes.map(({ argoSessionId }) => argoSessionId)).toEqual([
    'session-1',
    'session-1',
  ]);
  expect(new Set(routes.map(({ argoServerId }) => argoServerId))).toEqual(
    new Set([
      (await first.caller.devices.serverKey()).publicKey,
      (await second.caller.devices.serverKey()).publicKey,
    ]),
  );
});

it('delivers only the newest pending completion when a Conversation read-out is still queued', async () => {
  const provider = new FakeConversationProvider({ connect: 'manual' });

  const host = await startAcpEngine({
    ...scenarios.reply,
    conversationProvider: provider,
    notificationOptions: { readOutGraceMs: 1500 },
  });

  const phone = await keepDeviceApp(await optedInPhone(host, testToken));
  onTestFinished(phone.close);
  await host.caller.session.open({ sessionId: 'session-1' });
  await phone.caller.conversation.start.mutate({
    sessionId: 'session-1',
    offer,
  });
  provider.call.connect();
  const send = observeExpo();

  const endings = async (): Promise<
    Awaited<ReturnType<typeof host.caller.feed.page>>['rows']
  > => {
    const { rows } = await host.caller.feed.page({
      sessionId: 'session-1',
      direction: 'tail',
    });

    return rows.filter(
      (row) => row.sessionUpdate === 'notice' && row._meta?.argo?.turnEnd,
    );
  };

  for (const number of [1, 2]) {
    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: `Complete Turn ${number}` }],
    });
    await expect.poll(endings).toHaveLength(number);
  }

  await expect.poll(() => send, { timeout: 3500 }).toHaveBeenCalledOnce();
  const latest = (await endings()).at(-1);
  const [, init] = send.mock.calls[0] ?? [];

  const route = z
    .object({ data: NotificationPushRoute })
    .parse(JSON.parse(pushBody(init))).data;

  expect(route.argoNotificationId).toBe(`session-1:turn:${latest?.turnId}`);
});

it.each([shownReply, 'older revision'] as const)(
  'rechecks the %s a different Device marked seen before dispatch',
  async (read) => {
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());

    const host = await startAcpEngine({
      ...scenarios.reply,
      steps: [
        ...scenarios.reply.steps,
        { type: 'gate', waitFor: release.promise },
      ],
    });

    await optedInPhone(host, testToken);
    const send = observeExpo();

    const feed = (): ReturnType<typeof host.caller.feed.page> =>
      host.caller.feed.page({ sessionId: 'session-1', direction: 'tail' });

    await host.caller.session.open({ sessionId: 'session-1' });

    const stream = (
      await plain(
        host.caller.feed.subscribe({
          sessionId: 'session-1',
          after: null,
        }),
      )
    )[Symbol.asyncIterator]();

    await stream.next();

    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [
        { type: 'text', text: 'Look at this reply before the Turn ends' },
      ],
    });

    const shown = (
      await readThrough(
        stream,
        (event) =>
          event.type === 'row.upsert' &&
          event.row.sessionUpdate === 'agent_message',
      )
    ).at(-1);

    if (shown?.type !== 'row.upsert')
      throw new Error('Expected the Agent reply');
    await host.caller.session.markSeen({
      sessionId: 'session-1',
      revision: shown.rev - (read === 'older revision' ? 1 : 0),
    });
    release.resolve();

    await expect
      .poll(async () =>
        (await feed()).rows.some(
          (row) =>
            row.sessionUpdate === 'notice' && Boolean(row._meta?.argo?.turnEnd),
        ),
      )
      .toBe(true);

    if (read === shownReply)
      await new Promise<void>((resolve) => setTimeout(resolve, 450));

    await expect
      .poll(() => send.mock.calls.length)
      .toBe(read === shownReply ? 0 : 1);
  },
);

it('cancels an Expo completion retry after a different Device confirms reading the reply', async () => {
  const host = await startAcpEngine(scenarios.reply);
  await optedInPhone(host, testToken);
  const viewing = await pairPhone(host);

  const send = observeExpo(
    () => new Response(undefined, { status: providerUnavailable }),
  );

  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Read this after the first Expo attempt' }],
  });
  await expect.poll(() => send).toHaveBeenCalledOnce();

  const { rows } = await viewing.caller.feed.page.query({
    sessionId: 'session-1',
    direction: 'tail',
  });

  const reply = rows.findLast((row) => row.sessionUpdate === 'agent_message');

  if (!reply) throw new Error('Expected a committed Agent reply');
  await viewing.caller.session.markSeen.mutate({
    sessionId: 'session-1',
    revision: reply.revision,
  });

  // Observe past Expo's first retry interval after confirming the read.
  await new Promise<void>((resolve) => setTimeout(resolve, 1150));
  expect(send).toHaveBeenCalledOnce();
});

it('keeps the Device showing a Feed quiet and alerts another opted-in Device', async () => {
  const host = await startAcpEngine(scenarios.elicitation);
  const viewing = await keepDeviceApp(await pairPhone(host));
  const other = await pairPhone(host);
  const send = observeExpo();
  onTestFinished(viewing.close);
  await viewing.caller.notifications.setPushRegistration.mutate({
    token: testToken,
    badgeEnabled: false,
  });
  await other.caller.notifications.setPushRegistration.mutate({
    token: otherToken,
    badgeEnabled: false,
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
  expect(JSON.parse(pushBody(init))).toMatchObject({
    to: otherToken,
  });
});

it('keeps overlapping Permission and Elicitation alerts independently actionable', async () => {
  const requests = [
    ...scenarios.permission.steps,
    ...scenarios.elicitation.steps,
  ].filter(({ type }) => type === 'permission' || type === 'elicitation');

  const host = await startAcpEngine({
    ...scenarios.reply,
    steps: [{ type: 'parallel', steps: requests }],
  });

  await optedInPhone(host, testToken);
  const send = observeExpo();
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Ask two kinds of Input' }],
  });

  await expect.poll(() => send).toHaveBeenCalledTimes(2);
  expect(
    new Set(
      send.mock.calls.map(([, init]) => sentPush(init).data.argoRequestId),
    ).size,
  ).toBe(2);
});

it('drops a transient delivery retry when another Device resolves the exact request', async () => {
  const host = await startAcpEngine(scenarios.elicitation);
  const phone = await pairPhone(host);

  const send = observeExpo(
    () => new Response(undefined, { status: providerUnavailable }),
  );

  const desktop = connectNotificationApp(host.url);
  await desktop.ready;
  await phone.caller.notifications.setPushRegistration.mutate({
    token: testToken,
    badgeEnabled: false,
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
  expect(
    send.mock.calls.filter(([, init]) =>
      pushBody(init).includes('argoRequestId'),
    ),
  ).toHaveLength(1);
});

it('refuses a registration without a paired phone identity', async () => {
  const host = await startAcpEngine();
  const ticket = (await host.caller.pairing.mint()).invite.ticket;
  const { caller } = await connectAsDevice(host, { ticket, platform: 'macos' });

  await expect(
    caller.notifications.setPushRegistration.mutate({
      token: testToken,
      badgeEnabled: false,
    }),
  ).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
});

const replacementToken = 'ExpoPushToken[refreshed-phone]';

async function optedInPhone(
  host: Host,
  token: string,
): Promise<Awaited<ReturnType<typeof pairPhone>>> {
  const phone = await pairPhone(host);
  await phone.caller.notifications.setPushRegistration.mutate({
    token,
    badgeEnabled: false,
  });

  return phone;
}

const SentPush = z.object({
  to: z.string(),
  data: z.object({ argoRequestId: z.string() }),
});

const sentPush = (init: RequestInit | undefined): z.infer<typeof SentPush> =>
  SentPush.parse(JSON.parse(pushBody(init)));

const recipients = (send: ReturnType<typeof observeExpo>): string[] =>
  send.mock.calls.map(
    ([, init]) =>
      z.object({ to: z.string() }).parse(JSON.parse(pushBody(init))).to,
  );

it.each(['refreshes', 'opts out', 'unpairs'] as const)(
  'keeps another Device eligible when a phone %s',
  async (change) => {
    const host = await startAcpEngine(scenarios.elicitation);
    const phone = await optedInPhone(host, testToken);
    await optedInPhone(host, otherToken);

    await (change === 'unpairs'
      ? host.caller.devices.unpair({ deviceId: phone.deviceId })
      : phone.caller.notifications.setPushRegistration.mutate({
          token: change === 'refreshes' ? replacementToken : null,
          badgeEnabled: false,
        }));

    const send = observeExpo();
    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: 'Check both Device registrations' }],
    });

    await expect.poll(() => recipients(send)).toContain(otherToken);
    /*
     * The writer committed the changed registration before the request began.
     * Observe two send intervals to detect a second, stale recipient.
     */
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

it.each(['confirmed', 'interrupted'] as const)(
  'keeps the Conversation Device quiet only for a %s Read-out',
  async (outcome) => {
    const provider = new FakeConversationProvider({ connect: 'manual' });
    const readOutGraceMs = 450;

    const host = await startAcpEngine({
      ...scenarios.reply,
      conversationProvider: provider,
      notificationOptions: { readOutGraceMs },
    });

    const phone = await keepDeviceApp(await optedInPhone(host, testToken));
    await optedInPhone(host, otherToken);
    onTestFinished(phone.close);
    await host.caller.session.open({ sessionId: 'session-1' });
    await phone.caller.conversation.start.mutate({
      sessionId: 'session-1',
      offer,
    });
    provider.call.connect();

    const send = observeExpo();
    await host.caller.session.prompt({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: 'Read this answer aloud' }],
    });
    await expect
      .poll(() =>
        provider.call.sent.some(({ text }) => text.includes(sharedReply)),
      )
      .toBe(true);
    provider.call.emit({ type: 'speaking', speaking: true });
    provider.call.emit({
      type: 'voice.transcript',
      id: 'read-out',
      text: 'The Turn is finished.',
      final: false,
    });

    await expect.poll(() => recipients(send)).toEqual([otherToken]);
    // Exceed the initial grace while the exact correlated reply is still being spoken.
    await new Promise<void>((resolve) =>
      setTimeout(resolve, readOutGraceMs + 125),
    );
    expect(recipients(send)).toEqual([otherToken]);

    if (outcome === 'confirmed')
      provider.call.emit({ type: 'voice.turn.completed', id: 'read-out' });
    else
      provider.call.emit({
        type: 'speaking',
        speaking: false,
        interrupted: true,
      });

    const expected =
      outcome === 'confirmed' ? [otherToken] : [otherToken, testToken];

    await expect
      .poll(
        () =>
          send.mock.calls
            .map(
              ([, init]) =>
                z.object({ to: z.string() }).parse(JSON.parse(pushBody(init)))
                  .to,
            )
            .sort(),
        { timeout: 5000 },
      )
      .toEqual(expected.sort());

    if (outcome === 'confirmed')
      await new Promise<void>((resolve) =>
        setTimeout(resolve, readOutGraceMs + 100),
      );

    expect(recipients(send).sort()).toEqual(expected.sort());
  },
  10_000,
);
