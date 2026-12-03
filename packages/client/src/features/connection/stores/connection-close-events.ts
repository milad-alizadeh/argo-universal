import type { AppSocketClose } from '@repo/contracts/app-web-socket';
import type { Connection } from './connection';

type Listener = (event: AppSocketClose) => void;

const listeners = new WeakMap<Connection, Set<Listener>>();

export function observeConnectionClose(
  connection: Connection,
  listener: Listener,
): () => void {
  const current = listeners.get(connection) ?? new Set<Listener>();
  listeners.set(connection, current);
  current.add(listener);

  return () => void current.delete(listener);
}

export function reportConnectionClose(
  connection: Connection,
  event: AppSocketClose,
): void {
  for (const listener of listeners.get(connection) ?? []) listener(event);
}
