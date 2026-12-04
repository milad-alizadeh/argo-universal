import type { AppServer } from './app-server';

export interface StartServerOption {
  value: string;
  label: string;
}

interface StartServerFacts {
  servers: readonly AppServer[];
  lookingAt: string;
  // The ids of the Servers the App holds a Connection to.
  held: ReadonlySet<string>;
}

/*
 * The Servers a new Session can start on: the one the App is looking at and every other Server it holds a Connection
 * to, in the App's own order. The Session runs on the Server chosen, with that Server's own Agents and Projects
 * (ADR-0071).
 */
export function startServerOptions({
  servers,
  lookingAt,
  held,
}: StartServerFacts): StartServerOption[] {
  return servers
    .filter(({ id }) => id === lookingAt || held.has(id))
    .map(({ id, name }) => ({ value: id, label: name }));
}

// Choosing another Server moves the App to it, so New Session reads that Server's Projects and Agents; the same one changes nothing.
export function chooseStartServer(
  chosen: string,
  lookingAt: string,
): { look: string } | undefined {
  return chosen === lookingAt ? undefined : { look: chosen };
}
