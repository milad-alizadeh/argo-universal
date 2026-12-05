import { expect, it } from 'vitest';
import { NotificationPushRoute } from './index';

it('accepts only routing references in a push payload', () => {
  const route = {
    argoServerId: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    argoSessionId: 'session-id',
    argoRequestId: 'request-id',
    argoNotificationId: 'session-id:permission:request-id',
  };

  expect(NotificationPushRoute.parse(route)).toEqual(route);
  expect(
    NotificationPushRoute.safeParse({
      ...route,
      argoServerId: 'https://example.com',
    }).success,
  ).toBe(false);
  expect(
    NotificationPushRoute.safeParse({
      ...route,
      argoSessionId: '../settings',
    }).success,
  ).toBe(false);
  expect(
    NotificationPushRoute.safeParse({ ...route, action: 'allow' }).success,
  ).toBe(false);
});
