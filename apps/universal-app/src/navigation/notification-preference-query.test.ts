import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import {
  notificationPreference,
  type PreferenceStore,
  saveNotificationPreference,
} from './notification-preference-query';

function memoryStore(stored: string | null = null): PreferenceStore & {
  value: string | null;
} {
  return {
    value: stored,
    read() {
      return Promise.resolve(this.value);
    },
    write(value) {
      this.value = value;

      return Promise.resolve();
    },
  };
}

const brokenStore: PreferenceStore = {
  read: () => Promise.reject(new Error('storage unavailable')),
  write: () => Promise.reject(new Error('disk full')),
};

const read = (store: PreferenceStore): Promise<boolean> =>
  new QueryClient().fetchQuery(notificationPreference(store));

test('a stored "true" reads as on and anything else as off', async () => {
  expect(await read(memoryStore('true'))).toBe(true);
  expect(await read(memoryStore('false'))).toBe(false);
  expect(await read(memoryStore())).toBe(false);
});

test('an unreadable preference reads as off', async () => {
  expect(await read(brokenStore)).toBe(false);
});

test('choosing updates the cache at once and keeps the choice on this Device', () => {
  const client = new QueryClient();
  const store = memoryStore();

  saveNotificationPreference(client, store, true);

  expect(client.getQueryData(notificationPreference(store).queryKey)).toBe(
    true,
  );
  expect(store.value).toBe('true');
});

test('a failed write leaves the chosen value in the cache', async () => {
  const client = new QueryClient();

  saveNotificationPreference(client, brokenStore, false);
  await Promise.resolve();

  expect(
    client.getQueryData(notificationPreference(brokenStore).queryKey),
  ).toBe(false);
});
