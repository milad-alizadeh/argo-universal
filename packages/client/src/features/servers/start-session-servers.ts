import type { AppServer } from './app-server';

export interface StartServerOption {
  value: string;
  label: string;
}

interface StartServerFacts {
  servers: readonly AppServer[];
  lookingAt: string;
  connectedIds: ReadonlySet<string>;
}

/*
 * The Servers a new Session can start on: the one the App is looking at and every other Server it holds a Connection
 * to, in the App's own order. Each is read over
 * its own Connection (ADR-0022).
 */
export function startServerOptions({
  servers,
  lookingAt,
  connectedIds,
}: StartServerFacts): StartServerOption[] {
  return servers
    .filter(({ id }) => id === lookingAt || connectedIds.has(id))
    .map(({ id, name }) => ({ value: id, label: name }));
}
