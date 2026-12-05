import type { AppRouter } from '@repo/engine/router';
import { QueryClient } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { restoreFromDevice } from '../src/server-cache';
import { keyedTrpc } from './keyed-trpc.mocks';

// Registers a Server as the App does, without starting a Connection or its Device writer.
export function restoreMockServer(
  queryClient: QueryClient,
  serverId: string,
): QueryClient {
  const trpc = keyedTrpc(
    createTRPCClient<AppRouter>({ links: [] }),
    queryClient,
    serverId,
  );

  restoreFromDevice(queryClient, trpc, { serverId });

  return queryClient;
}

export const createDeviceQueryClient = (serverId: string): QueryClient =>
  restoreMockServer(new QueryClient(), serverId);
