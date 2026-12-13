import { z } from 'zod';

const eventFields = {
  id: z.string().min(1),
  serverId: z.string().min(1),
  sessionId: z.string().min(1),
  title: z.string(),
  occurredAt: z.int(),
};

export const NotificationEvent = z.discriminatedUnion('kind', [
  z.strictObject({
    ...eventFields,
    kind: z.literal('turn_ended'),
    turnId: z.string().min(1),
  }),
  z.strictObject({
    ...eventFields,
    kind: z.literal('input_requested'),
    turnId: z.string().nullable(),
    requestId: z.string().min(1),
    requestKind: z.enum(['permission', 'elicitation', 'plan']),
  }),
]);

export type NotificationEvent = z.infer<typeof NotificationEvent>;

export const NotificationAttention = z.strictObject({
  sessionId: z.string().min(1).nullable(),
});

export const NotificationSubscription = z.strictObject({
  deliver: z.boolean(),
});

export const notificationFailureLimit = 200;

export const NotificationAcknowledgement = z.strictObject({
  id: z.string().min(1),
  // Only a test notification is answered when it fails: why the system did not show it.
  failure: z.string().max(notificationFailureLimit).optional(),
});

// A diagnostic alert the Server sends to check that a Device shows notifications at all; it opens nothing.
export const NotificationTest = z.strictObject({
  id: z.string().min(1),
  serverId: z.string().min(1),
  title: z.string(),
  body: z.string(),
  occurredAt: z.int(),
});

export type NotificationTest = z.infer<typeof NotificationTest>;

export const NotificationStreamEvent = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('ready'),
    serverId: z.string(),
    heartbeatMs: z.int().positive(),
  }),
  z.strictObject({
    type: z.literal('notification'),
    notification: NotificationEvent,
  }),
  z.strictObject({
    type: z.literal('test'),
    test: NotificationTest,
  }),
]);

export type NotificationStreamEvent = z.infer<typeof NotificationStreamEvent>;

const requestReferenceLimit = 256;

const notificationReferenceLimit = 512;

// The provider carries routing references and generic copy only.
export const NotificationPushRoute = z.strictObject({
  // Pairing keeps the base64url-encoded X25519 SubjectPublicKeyInfo.
  argoServerId: z.string().regex(/^MCowBQYDK2VuAyEA[A-Za-z0-9_-]{43}$/),
  argoSessionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  argoRequestId: z.string().min(1).max(requestReferenceLimit).optional(),
  argoNotificationId: z.string().min(1).max(notificationReferenceLimit),
});

export type NotificationPushRoute = z.infer<typeof NotificationPushRoute>;

export const NotificationPushRegistration = z.strictObject({
  token: z
    .string()
    .regex(/^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,256}\]$/)
    .nullable(),
  badgeEnabled: z.boolean(),
});

export const needsInputNotificationChannel = 'needs-input';

export const turnCompletionsNotificationChannel = 'turn-completions';

const LegacyPushRoute = NotificationPushRoute.pick({
  argoServerId: true,
  argoSessionId: true,
});

interface PushData {
  argoServerId?: unknown;
  argoSessionId?: unknown;
  argoRequestId?: unknown;
  argoNotificationId?: unknown;
}

type PushTarget =
  | { kind: 'session'; route: NotificationPushRoute }
  | { kind: 'malformed' | 'unpaired' };

export function classifyNotificationPush(
  payload: PushData | null | undefined,
  servers: readonly { id: string }[],
  legacyIdentifier?: string,
): PushTarget {
  const route =
    NotificationPushRoute.safeParse(payload).data ??
    legacyTapRoute(payload, legacyIdentifier);

  if (!route) return { kind: 'malformed' };

  if (!servers.some(({ id }) => id === route.argoServerId))
    return { kind: 'unpaired' };

  return { kind: 'session', route };
}

// A cold or warm tap can open only a Server this App already paired with.
export function notificationTapRoute(
  payload: PushData | null | undefined,
  servers: readonly { id: string }[],
  legacyIdentifier?: string,
): NotificationPushRoute | undefined {
  const target = classifyNotificationPush(payload, servers, legacyIdentifier);

  return target.kind === 'session' ? target.route : undefined;
}

function legacyTapRoute(
  payload: PushData | null | undefined,
  identifier: string | undefined,
): NotificationPushRoute | undefined {
  if (!identifier) return undefined;

  const legacy = LegacyPushRoute.safeParse(payload).data;

  return legacy ? { ...legacy, argoNotificationId: identifier } : undefined;
}
