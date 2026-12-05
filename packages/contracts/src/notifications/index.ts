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

export const NotificationAcknowledgement = z.strictObject({
  id: z.string().min(1),
});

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
]);

export type NotificationStreamEvent = z.infer<typeof NotificationStreamEvent>;

// The provider carries routing references and generic copy only.
export const NotificationPushRoute = z.strictObject({
  // Pairing keeps the base64url-encoded X25519 SubjectPublicKeyInfo.
  argoServerId: z.string().regex(/^MCowBQYDK2VuAyEA[A-Za-z0-9_-]{43}$/),
  argoSessionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  argoRequestId: z.string().min(1).max(256).optional(),
  argoNotificationId: z.string().min(1).max(512),
});

export type NotificationPushRoute = z.infer<typeof NotificationPushRoute>;

export const NotificationPushRegistration = z.strictObject({
  token: z
    .string()
    .regex(/^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,256}\]$/)
    .nullable(),
  badgeEnabled: z.boolean().optional(),
});

export const needsInputNotificationChannel = 'needs-input';
export const turnCompletionsNotificationChannel = 'turn-completions';

const LegacyPushRoute = NotificationPushRoute.pick({
  argoServerId: true,
  argoSessionId: true,
});

// A cold or warm tap can open only a Server this App already paired with.
export function notificationTapRoute(
  payload: unknown,
  servers: readonly { id: string }[],
  legacyIdentifier?: string,
): NotificationPushRoute | undefined {
  const route =
    NotificationPushRoute.safeParse(payload).data ??
    legacyTapRoute(payload, legacyIdentifier);

  return route && servers.some(({ id }) => id === route.argoServerId)
    ? route
    : undefined;
}

function legacyTapRoute(
  payload: unknown,
  identifier: string | undefined,
): NotificationPushRoute | undefined {
  if (!identifier) return undefined;
  const legacy = LegacyPushRoute.safeParse(payload).data;
  return legacy ? { ...legacy, argoNotificationId: identifier } : undefined;
}
