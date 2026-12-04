import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  queryOptions,
  type UseQueryOptions,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useServerScope } from '#lib/product/server-scope';
import { serverKey } from '../../../lib/product/server-key';

const storageKey = 'follow-up-suggestions';

let writes = Promise.resolve();

export async function loadFollowUpSuggestions(): Promise<boolean> {
  await writes;

  try {
    return (await AsyncStorage.getItem(storageKey)) !== 'false';
  } catch (cause) {
    console.error('Could not load Follow-up suggestions preference', cause);

    return true;
  }
}

export function saveFollowUpSuggestions(enabled: boolean): void {
  writes = writes
    .then(() => AsyncStorage.setItem(storageKey, String(enabled)))
    .catch((cause: unknown) =>
      console.error('Could not save Follow-up suggestions preference', cause),
    );
}

const preference = (
  serverId: string,
): UseQueryOptions<boolean, Error, boolean, readonly unknown[]> =>
  queryOptions({
    queryKey: serverKey(serverId, 'follow-up-suggestions'),
    queryFn: loadFollowUpSuggestions,
    staleTime: Infinity,
    networkMode: 'always',
  });

type FollowUpPreference = {
  enabled: boolean | undefined;
  choose: (enabled: boolean) => void;
};

export function useFollowUpSuggestionsPreference(): FollowUpPreference {
  const client = useQueryClient();
  const options = preference(useServerScope().id);
  const { data } = useQuery(options);

  return {
    enabled: data,
    choose: (enabled) => {
      client.setQueryData(options.queryKey, enabled);
      saveFollowUpSuggestions(enabled);
    },
  };
}
