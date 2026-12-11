import { expect, it } from 'vitest';
import { notificationTapRoute, NotificationPushRoute } from './index';

const serverHandle =
  'MCowBQYDK2VuAyEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

it('accepts only routing references in a push payload', () => {
  const route = {
    argoServerId: serverHandle,
    argoSessionId: 'session-id',
    argoRequestId: 'request-id',
    argoNotificationId: 'session-id:permission:request-id',
  };

  expect(NotificationPushRoute.parse(route)).toEqual(route);
  expect(
    NotificationPushRoute.safeParse({
      ...route,
      argoServerId: serverHandle.slice(16),
    }).success,
  ).toBe(false);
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

it('routes a tap only to a paired Server and accepts old data only from a legacy local alert', () => {
  const server = { id: serverHandle };
  const legacy = { argoServerId: server.id, argoSessionId: 'session-id' };

  const remote = {
    ...legacy,
    argoNotificationId: 'new-alert',
    argoRequestId: 'request-id',
  };

  expect(notificationTapRoute(remote, [])).toBeUndefined();
  expect(notificationTapRoute(remote, [server])).toEqual(remote);
  expect(notificationTapRoute(legacy, [server])).toBeUndefined();
  expect(notificationTapRoute(legacy, [server], 'old-alert')).toEqual({
    ...legacy,
    argoNotificationId: 'old-alert',
  });
  const malformedLegacy = { ...legacy, action: 'allow' };
  expect(
    notificationTapRoute(malformedLegacy, [server], 'old-alert'),
  ).toBeUndefined();
});
