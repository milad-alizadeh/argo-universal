import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import {
  askNotificationPermission,
  type PermissionReading,
  type PushAvailability,
  pushAvailability,
  type PushSystem,
} from './push-availability';

const defaultToken = 'ExpoPushToken[a]';

const granted: PermissionReading = {
  granted: true,
  canAskAgain: true,
  status: 'granted',
  allowsBadge: true,
};

const undetermined: PermissionReading = {
  granted: false,
  canAskAgain: true,
  status: 'undetermined',
  allowsBadge: false,
};

const denied: PermissionReading = {
  granted: false,
  canAskAgain: false,
  status: 'denied',
  allowsBadge: false,
};

// A faithful stand-in for the phone's notification system; each field is what the system would answer.
interface FakeSystem extends PushSystem {
  platform: 'ios' | 'android';
  permission: PermissionReading | Error;
  expoToken: string | Error;
  tokenRequests: (string | undefined)[];
  channelsPrepared: number;
  permissionRequests: number;
}

function fakeSystem(overrides: Partial<FakeSystem> = {}): FakeSystem {
  const system: FakeSystem = {
    platform: 'ios',
    permission: granted,
    expoToken: defaultToken,
    tokenRequests: [],
    channelsPrepared: 0,
    permissionRequests: 0,
    prepareChannels() {
      system.channelsPrepared += 1;

      return Promise.resolve();
    },
    readPermission() {
      return system.permission instanceof Error
        ? Promise.reject(system.permission)
        : Promise.resolve(system.permission);
    },
    requestPermission() {
      system.permissionRequests += 1;

      return Promise.resolve();
    },
    readExpoToken(deviceToken) {
      system.tokenRequests.push(deviceToken);

      return system.expoToken instanceof Error
        ? Promise.reject(system.expoToken)
        : Promise.resolve(system.expoToken);
    },
    ...overrides,
  };

  return system;
}

const read = (
  system: PushSystem,
  enabled: boolean,
  deviceToken?: string,
): Promise<PushAvailability> =>
  new QueryClient().fetchQuery(pushAvailability(system, enabled, deviceToken));

test('an allowed Device that opted in delivers push with the Expo token and the badge permission', async () => {
  expect(await read(fakeSystem(), true)).toEqual({
    permission: 'Allowed',
    delivery: { kind: 'push', token: defaultToken, badge: true },
  });
});

test('Android never reports a badge permission and prepares its channels', async () => {
  const system = fakeSystem({ platform: 'android' });

  const reading = await read(system, true);

  expect(reading.delivery).toEqual({
    kind: 'push',
    token: defaultToken,
    badge: false,
  });
  expect(system.channelsPrepared).toBeGreaterThan(0);
});

test('a Device that opted out revokes its registration without asking for a token', async () => {
  const system = fakeSystem();

  expect(await read(system, false)).toEqual({
    permission: 'Allowed',
    delivery: { kind: 'push', token: null, badge: false },
  });
  expect(system.tokenRequests).toEqual([]);
});

test('system permission that is not granted revokes the registration and says why', async () => {
  const asked = await read(fakeSystem({ permission: undetermined }), true);
  const blocked = await read(fakeSystem({ permission: denied }), true);

  expect(asked.permission).toBe('Not requested');
  expect(blocked).toEqual({
    permission: 'Blocked',
    delivery: { kind: 'push', token: null, badge: false },
  });
});

test('a token Expo cannot supply reads as push unavailable', async () => {
  const system = fakeSystem({ expoToken: new Error('offline') });

  expect((await read(system, true)).delivery).toEqual({
    kind: 'push-unavailable',
    badge: true,
  });
});

test('an unreadable permission leaves the registration alone', async () => {
  const system = fakeSystem({ permission: new Error('no native module') });

  expect(await read(system, true)).toEqual({
    permission: 'Unavailable',
    delivery: { kind: 'idle' },
  });
});

test('a rotated device token is exchanged for its Expo token', async () => {
  const system = fakeSystem();

  await read(system, true, 'apns-rotated');

  expect(system.tokenRequests).toEqual(['apns-rotated']);
});

test('asking prepares channels first and requests only when the system can still ask', async () => {
  const askable = fakeSystem({ permission: undetermined });
  const blocked = fakeSystem({ permission: denied });
  const allowed = fakeSystem();

  await askNotificationPermission(askable);
  await askNotificationPermission(blocked);
  await askNotificationPermission(allowed);

  expect(askable.channelsPrepared).toBe(1);
  expect(askable.permissionRequests).toBe(1);
  expect(blocked.permissionRequests).toBe(0);
  expect(allowed.permissionRequests).toBe(0);
});
