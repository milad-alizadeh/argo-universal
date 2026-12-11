import type { AppRouter } from '@repo/engine/router';
import type { QueryClient } from '@tanstack/react-query';
import type { TRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import type { TRPC } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';

// The App's tRPC proxy over a client, with the keys of the Server the previews stand on.
export const keyedTrpc = (
  client: TRPCClient<AppRouter>,
  queryClient: QueryClient,
  serverId = ownServerId,
): TRPC =>
  createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client,
    queryClient,
    keyPrefix: serverId,
  });
