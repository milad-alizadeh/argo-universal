import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { useServerScope } from '#lib/product/server-scope';

/*
 * What this Device last chose on New Session, by the name it is stored under, such as `selected-agent`. Agents and
 * Projects are each one Server's own, so each Server is remembered apart (ADR-0022).
 */
export interface RememberedChoice {
  chosen: string | undefined;
  // The stored choice has been read, so `chosen` is undefined only when there is none.
  loaded: boolean;
  remember: (id: string) => void;
}

const storageKey = (serverId: string, name: string): string =>
  `${serverId}:${name}`;

const queryKeyOf = (serverId: string, name: string): string[] => [
  'rememberedChoice',
  name,
  serverId,
];

function rememberChoice(
  cache: QueryClient,
  { serverId, name }: { serverId: string; name: string },
  id: string,
): void {
  cache.setQueryData(queryKeyOf(serverId, name), id);
  void AsyncStorage.setItem(storageKey(serverId, name), id).catch(() =>
    console.error(`Could not remember the ${name}`),
  );
}

export function useRememberedChoice(name: string): RememberedChoice {
  const cache = useQueryClient();
  const serverId = useServerScope().id;

  const query = useQuery({
    queryKey: queryKeyOf(serverId, name),
    queryFn: () => AsyncStorage.getItem(storageKey(serverId, name)),
    staleTime: Infinity,
  });

  const remember = useCallback(
    (id: string) => rememberChoice(cache, { serverId, name }, id),
    [cache, serverId, name],
  );

  return { chosen: query.data ?? undefined, loaded: query.isFetched, remember };
}
