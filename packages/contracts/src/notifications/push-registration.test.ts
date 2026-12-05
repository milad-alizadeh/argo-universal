import { expect, it } from 'vitest';
import { NotificationPushRegistration } from './index';

it('requires the App to send an explicit Server badge mode', () => {
  const token = 'ExpoPushToken[device]';

  expect(
    NotificationPushRegistration.safeParse({ token, badgeEnabled: false })
      .success,
  ).toBe(true);
  expect(NotificationPushRegistration.safeParse({ token }).success).toBe(false);
});
