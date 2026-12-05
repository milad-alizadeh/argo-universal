import { QueryClient } from '@tanstack/react-query';
import { keepServerQueries } from '../src/query-cache';

export function createQueryClient(serverId: string): QueryClient {
  const client = new QueryClient();
  keepServerQueries(client, serverId);

  return client;
}
