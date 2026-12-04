/*
 * A query key that belongs to one Server. One Server's keys never partial-match another's, because the Server's id is
 * the key's first part in the same shape tRPC's `keyPrefix` gives its own keys (`[[serverId], ...]`). Keys that belong
 * to the Device alone (`voice-devices`, `screen-sight-enabled`) stay unscoped.
 */
export const serverKey = (
  serverId: string,
  ...parts: readonly unknown[]
): readonly unknown[] => [[serverId], ...parts];

// The Server a scoped key belongs to.
export function serverIdOf(queryKey: readonly unknown[]): string | undefined {
  const [prefix] = queryKey;
  const id = Array.isArray(prefix) ? prefix[0] : undefined;

  return typeof id === 'string' ? id : undefined;
}
