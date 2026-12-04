import type { Href } from 'expo-router';

export const sessionRoute = '/sessions/[id]';

export const sessionHref = (id: string, serverId: string): Href => ({
  pathname: sessionRoute,
  params: { id, server: serverId },
});
