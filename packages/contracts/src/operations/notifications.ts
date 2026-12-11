import { z } from 'zod';
import type { OperationDefinition } from './index';

/*
 * How one paired Device answered a test notification:
 * `delivered`: the desktop App showed it, or Expo's receipt says Apple or Google took it.
 * `accepted`: Expo took it but has no receipt yet. `refused`: Expo, Apple, Google or the system said no, with why.
 * `not_shown`: the desktop App did not confirm it. `notifications_off`: the App is connected with notifications off.
 * `no_push_token`: a phone that has not turned notifications on, or is not connected.
 */
export const NotificationTestOutcome = z.enum([
  'delivered',
  'accepted',
  'refused',
  'not_shown',
  'notifications_off',
  'no_push_token',
]);

export const NotificationTestDevice = z.strictObject({
  deviceId: z.string(),
  name: z.string(),
  platform: z.string(),
  via: z.enum(['expo', 'app', 'none']),
  outcome: NotificationTestOutcome,
  detail: z.string(),
});

export type NotificationTestDevice = z.infer<typeof NotificationTestDevice>;

export const NotificationTestResult = z.strictObject({
  sentAt: z.int(),
  devices: z.array(NotificationTestDevice),
});

export type NotificationTestResult = z.infer<typeof NotificationTestResult>;

export const notificationOperations = {
  'notifications.test': {
    id: 'notifications.test',
    label: 'Test notifications',
    icon: 'notifications',
    description:
      'Send a test notification to every paired Device and report what each answered: Expo and Apple or Google for phones, the macOS result for the desktop App. Use it when notifications do not arrive.',
    params: z.strictObject({}),
    result: NotificationTestResult,
    tier: 'act',
    policy: 'allow',
    keywords: ['notification', 'push', 'apns', 'expo', 'alert', 'diagnose'],
  },
} as const satisfies Record<string, OperationDefinition>;
