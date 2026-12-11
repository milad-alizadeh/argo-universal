import { sessionRoute } from '@repo/contracts/session-route';
import type { Href } from 'expo-router';

export { sessionRoute };

export const sessionHref = (
  id: string,
  serverId: string,
  requestId?: string,
): Href => ({
  pathname: sessionRoute,
  params: { id, server: serverId, ...(requestId && { request: requestId }) },
});
