import {
  type QueryClient,
  queryOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';

export interface PreferenceStore {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
}

/*
 * Kept on this Device, never on the Server: each Device opts in to system notifications on its own (ADR-0075).
 * A Device-only key, so it stays unscoped (ADR-0073).
 */
export const notificationPreference = (
  store: PreferenceStore,
): UseQueryOptions<boolean, Error, boolean, ['notification-preference']> =>
  queryOptions({
    queryKey: ['notification-preference'],
    queryFn: async (): Promise<boolean> => {
      try {
        return (await store.read()) === 'true';
      } catch {
        return false;
      }
    },
    staleTime: Infinity,
    networkMode: 'always',
  });

export function saveNotificationPreference(
  client: QueryClient,
  store: PreferenceStore,
  enabled: boolean,
): void {
  client.setQueryData(notificationPreference(store).queryKey, enabled);
  void store.write(String(enabled)).catch(() => {});
}
