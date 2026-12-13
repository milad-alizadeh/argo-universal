import { EventEmitter } from 'node:events';
import type { NotificationEvent } from '@repo/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ConfirmedReadOut } from '../conversation/conversation-types';
import { createRpcContext } from '../rpc';
import {
  NotificationQueue,
  type NotificationTransport,
  type QueuedNotification,
} from './notification-queue';
import { notificationOptions } from './options';
import type { NotificationReadOutSource } from './read-outs';

const phone = 'phone';

const laptop = 'laptop';

const retryMs = 2000;

const lifetimeMs = 60_000;

const readOutGraceMs = 3500;

const queueLimit = 64;

const session = 'session-1';

let turn = 0;

// The fake timers' clock, which the queue reads through `Date.now`.
const clock = (): number => Number(vi.getMockedSystemTime());

type Completion = Extract<NotificationEvent, { kind: 'turn_ended' }>;

function completion(sessionId = session): Completion {
  turn += 1;

  return {
    kind: 'turn_ended',
    id: `${sessionId}:turn:${turn}`,
    serverId: 'server',
    sessionId,
    title: 'Session',
    turnId: `turn-${turn}`,
    occurredAt: clock(),
  };
}

function inputRequest(sessionId = session): NotificationEvent {
  return {
    kind: 'input_requested',
    id: `${sessionId}:elicitation:request-1`,
    serverId: 'server',
    sessionId,
    title: 'Session',
    turnId: null,
    requestId: 'request-1',
    requestKind: 'elicitation',
    occurredAt: clock(),
  };
}

interface RecordingTransport extends NotificationTransport {
  offers: QueuedNotification[];
  offered: () => string[];
}

/** Records every offer. A stream leaves offers untaken until acknowledged. */
function transport(
  devices: string[],
  takes: 'on offer' | 'on acknowledge',
): RecordingTransport {
  const offers: QueuedNotification[] = [];

  return {
    offers,
    offered: () => offers.map(({ event }) => event.id),
    devices: () => devices,
    offer: (notification): boolean => {
      offers.push(notification);

      return takes === 'on offer';
    },
  };
}

/** Like an App's stream: the App takes a Notification by acknowledging it. */
const streamTo = (deviceId: string): RecordingTransport =>
  transport([deviceId], 'on acknowledge');

/** Like the Expo outbox: it takes every Notification it is offered. */
const pushTo = (...devices: string[]): RecordingTransport =>
  transport(devices, 'on offer');

/** A Conversation on one Device, as the Conversation port reports it. */
interface FakeConversation {
  source: NotificationReadOutSource;
  start: (sessionId: string) => void;
  speak: (turnId: string) => void;
  silence: () => void;
  confirm: (event: Completion) => void;
}

function conversationOn(deviceId: string): FakeConversation {
  const socket = new EventEmitter();

  const { connection } = createRpcContext(socket, null, {
    serverDevice: false,
    deviceId,
  });

  const confirmed = new Set<(event: ConfirmedReadOut) => void>();
  let call: string | undefined;
  let speaking: string | undefined;

  return {
    source: {
      onConfirmedReadOut: (handler) => {
        confirmed.add(handler);

        return (): void => {
          confirmed.delete(handler);
        };
      },
      readOutConnection: (sessionId, turnId) =>
        sessionId === call && (turnId === undefined || turnId === speaking)
          ? connection.signal
          : undefined,
    },
    start: (sessionId) => (call = sessionId),
    speak: (turnId) => (speaking = turnId),
    silence: () => (speaking = undefined),
    confirm: (event) => {
      for (const handler of confirmed)
        handler({
          type: 'readOut.confirmed',
          sessionId: event.sessionId,
          turnId: event.turnId,
          connection: connection.signal,
        });
    },
  };
}

function queue(
  input: Partial<ConstructorParameters<typeof NotificationQueue>[0]> = {},
): NotificationQueue {
  return new NotificationQueue({
    options: notificationOptions({ retryMs, lifetimeMs, readOutGraceMs }),
    stillApplies: () => true,
    ...input,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it('offers a Notification at once to every transport that reaches its Device', () => {
  const notifications = queue();
  const push = pushTo(phone, laptop);
  const stream = streamTo(laptop);
  notifications.attach(push);
  notifications.attach(stream);
  const event = completion();

  notifications.publish(event);

  expect(push.offers.map(({ deviceId }) => deviceId).sort()).toEqual(
    [laptop, phone].sort(),
  );
  expect(stream.offered()).toEqual([event.id]);
  notifications.close();
});

it('offers again every retry interval until the Device takes the Notification', () => {
  const notifications = queue();
  const push = pushTo(phone);
  const stream = streamTo(phone);
  notifications.attach(push);
  notifications.attach(stream);
  const event = completion();
  notifications.publish(event);

  vi.advanceTimersByTime(retryMs);
  expect(stream.offered()).toEqual([event.id, event.id]);
  expect(push.offered()).toEqual([event.id]);

  expect(notifications.acknowledge(stream, event.id)).toBe(true);
  expect(notifications.acknowledge(stream, event.id)).toBe(false);
  vi.advanceTimersByTime(retryMs * 3);
  expect(stream.offered()).toEqual([event.id, event.id]);
  notifications.close();
});

it('keeps a Device viewing the Session quiet and drops what waits for it there', () => {
  const notifications = queue();
  const onPhone = streamTo(phone);
  const onLaptop = streamTo(laptop);
  notifications.attach(onPhone);
  notifications.attach(onLaptop);
  const waiting = completion();
  notifications.publish(waiting);

  notifications.view('phone-window', phone, session);
  expect(notifications.acknowledge(onPhone, waiting.id)).toBe(false);
  expect(notifications.acknowledge(onLaptop, waiting.id)).toBe(true);
  const viewed = completion();
  notifications.publish(viewed);
  vi.advanceTimersByTime(retryMs);

  expect(onPhone.offered()).toEqual([waiting.id]);
  expect(onLaptop.offered()).toEqual([waiting.id, viewed.id, viewed.id]);

  notifications.forget('phone-window');
  const later = completion();
  notifications.publish(later);
  expect(onPhone.offered()).toEqual([waiting.id, later.id]);
  notifications.close();
});

it('drops a Notification once its Session no longer owes it, at the next offer and before every send', () => {
  let pending = true;
  const notifications = queue({ stillApplies: () => pending });
  const push = pushTo(phone);
  const stream = streamTo(laptop);
  notifications.attach(push);
  notifications.attach(stream);
  const request = inputRequest();
  notifications.publish(request);
  expect(push.offers[0]?.claim()).toBe(true);

  pending = false;

  expect(push.offers[0]?.claim()).toBe(false);
  vi.advanceTimersByTime(retryMs);
  expect(stream.offered()).toEqual([request.id]);
  expect(notifications.acknowledge(stream, request.id)).toBe(false);
  notifications.close();
});

it('offers an untaken Notification until its lifetime is over, then drops it everywhere', () => {
  const notifications = queue();
  const push = pushTo(phone);
  const stream = streamTo(phone);
  notifications.attach(push);
  notifications.attach(stream);
  const event = completion();
  notifications.publish(event);

  vi.advanceTimersByTime(lifetimeMs - 1);
  const offersBeforeExpiry = stream.offers.length;
  expect(push.offers[0]?.claim()).toBe(true);
  vi.advanceTimersByTime(1);

  expect(push.offers[0]?.claim()).toBe(false);
  expect(notifications.acknowledge(stream, event.id)).toBe(false);
  vi.advanceTimersByTime(retryMs * 2);
  expect(stream.offers).toHaveLength(offersBeforeExpiry);
  notifications.close();
});

it('replaces a waiting completion with the Session’s newer one, but keeps one already offered', () => {
  const conversation = conversationOn(phone);
  conversation.start(session);
  const notifications = queue({ conversation: conversation.source });
  const stream = streamTo(phone);
  notifications.attach(stream);
  const offered = completion();

  notifications.publish(offered);
  expect(stream.offered()).toEqual([]);
  vi.advanceTimersByTime(readOutGraceMs);
  const replaced = completion();
  notifications.publish(replaced);
  const newest = completion();
  notifications.publish(newest);
  const otherSession = completion('session-2');
  notifications.publish(otherSession);
  vi.advanceTimersByTime(readOutGraceMs);

  expect(new Set(stream.offered())).toEqual(
    new Set([offered.id, newest.id, otherSession.id]),
  );
  expect(notifications.acknowledge(stream, offered.id)).toBe(true);
  expect(notifications.acknowledge(stream, replaced.id)).toBe(false);
  notifications.close();
});

it(`keeps at most ${queueLimit} Notifications for a Device, dropping the oldest`, () => {
  const notifications = queue();
  const stream = streamTo(phone);
  notifications.attach(stream);

  const events = Array.from({ length: queueLimit + 1 }, () =>
    completion(`session-${turn}`),
  );

  for (const event of events) notifications.publish(event);

  expect(
    [events[0], events[1], events[queueLimit]].map((event) =>
      notifications.acknowledge(stream, event?.id ?? ''),
    ),
  ).toEqual([false, true, true]);
  notifications.close();
});

it('gives the Device that may hear a Read-out its grace, and alerts other Devices at once', () => {
  const conversation = conversationOn(phone);
  conversation.start(session);
  const notifications = queue({ conversation: conversation.source });
  const push = pushTo(phone, laptop);
  notifications.attach(push);

  notifications.publish(completion());
  notifications.publish(inputRequest());

  const devices = (): string[] =>
    push.offers.map(({ deviceId, event }) => `${deviceId} ${event.kind}`);

  expect(devices().sort()).toEqual(
    [
      `${laptop} turn_ended`,
      `${laptop} input_requested`,
      `${phone} input_requested`,
    ].sort(),
  );
  vi.advanceTimersByTime(readOutGraceMs - 1);
  expect(devices()).toHaveLength(3);
  vi.advanceTimersByTime(1);
  expect(devices().at(-1)).toBe(`${phone} turn_ended`);
  notifications.close();
});

it('holds a completion while its Read-out plays and drops it once the Read-out is confirmed', () => {
  const conversation = conversationOn(phone);
  conversation.start(session);
  const notifications = queue({ conversation: conversation.source });
  const push = pushTo(phone);
  notifications.attach(push);
  const interrupted = completion();
  conversation.speak(interrupted.turnId);
  notifications.publish(interrupted);

  vi.advanceTimersByTime(readOutGraceMs * 2);
  expect(push.offers).toEqual([]);
  conversation.silence();
  vi.advanceTimersByTime(200);
  expect(push.offered()).toEqual([interrupted.id]);

  const confirmed = completion();
  conversation.speak(confirmed.turnId);
  notifications.publish(confirmed);
  vi.advanceTimersByTime(readOutGraceMs);
  conversation.confirm(confirmed);
  conversation.silence();
  vi.advanceTimersByTime(readOutGraceMs);
  expect(push.offered()).toEqual([interrupted.id]);
  notifications.close();
});

it('offers a completion again when its Read-out starts before a later send', () => {
  const conversation = conversationOn(phone);
  const notifications = queue({ conversation: conversation.source });
  const push = pushTo(phone);
  notifications.attach(push);
  const event = completion();
  notifications.publish(event);
  conversation.start(session);
  conversation.speak(event.turnId);

  expect(push.offers[0]?.claim()).toBe(false);
  vi.advanceTimersByTime(readOutGraceMs);
  expect(push.offered()).toEqual([event.id]);
  conversation.silence();
  vi.advanceTimersByTime(200);

  expect(push.offered()).toEqual([event.id, event.id]);
  expect(push.offers[1]?.claim()).toBe(true);
  notifications.close();
});

it('stops offering to a transport once it is detached', () => {
  const notifications = queue();
  const stream = streamTo(phone);
  notifications.attach(stream);
  notifications.publish(completion());
  notifications.detach(stream);
  vi.advanceTimersByTime(retryMs * 2);
  notifications.publish(completion());

  expect(stream.offers).toHaveLength(1);
  notifications.close();
});

it('does not offer a held completion again while a newer one for its Session waits', () => {
  const conversation = conversationOn(phone);
  const notifications = queue({ conversation: conversation.source });
  const push = pushTo(phone);
  notifications.attach(push);
  const older = completion();
  notifications.publish(older);
  conversation.start(session);
  const newer = completion();
  notifications.publish(newer);
  conversation.speak(older.turnId);

  expect(push.offers[0]?.claim()).toBe(false);
  conversation.silence();
  vi.advanceTimersByTime(readOutGraceMs);

  expect(push.offered()).toEqual([older.id, newer.id]);
  notifications.close();
});

it('logs why a Notification is skipped for the Device that shows its Session', () => {
  const log = vi.fn<(line: string) => void>();
  const notifications = queue({ log });
  notifications.attach(pushTo(phone, laptop));
  notifications.view('laptop-connection', laptop, session);
  const event = completion();

  notifications.publish(event);

  expect(log).toHaveBeenCalledWith(
    `Notification ${event.id} skipped for ${laptop}: the Device shows its Session`,
  );
  expect(log).toHaveBeenCalledWith(
    `Notification ${event.id} offered to ${phone}`,
  );
});

it('logs a Notification no Device takes', () => {
  const log = vi.fn<(line: string) => void>();
  const event = completion();

  queue({ log }).publish(event);

  expect(log).toHaveBeenCalledWith(
    `Notification ${event.id} held for no Device: none takes notifications`,
  );
});

it('logs a Notification that stopped applying before its send', () => {
  const log = vi.fn<(line: string) => void>();
  let applies = true;
  const notifications = queue({ log, stillApplies: () => applies });
  const push = pushTo(phone);
  notifications.attach(push);
  const event = completion();
  notifications.publish(event);
  applies = false;

  expect(push.offers[0]?.claim()).toBe(false);
  expect(log).toHaveBeenCalledWith(
    `Notification ${event.id} not sent to ${phone}: it no longer applies`,
  );
});
