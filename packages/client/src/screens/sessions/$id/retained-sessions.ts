export interface RetainedSessionAddress {
  serverId: string;
  sessionId: string;
  key: string;
}

export const sessionAddress = (
  serverId: string,
  sessionId: string,
): RetainedSessionAddress => ({
  serverId,
  sessionId,
  key: JSON.stringify([serverId, sessionId]),
});

const retainedSessionCount = 3;

// The Sessions whose pages stay mounted: the shown one first, then the ones shown most recently before it.
export function retainSession(
  recent: RetainedSessionAddress[],
  address: RetainedSessionAddress,
): RetainedSessionAddress[] {
  if (recent[0]?.key === address.key) return recent;

  return [address, ...recent.filter(({ key }) => key !== address.key)].slice(
    0,
    retainedSessionCount,
  );
}

/*
 * The kept pages in the order they are drawn: by Server and id, never by recency. A switch then only adds or
 * removes a page. Drawn most recent first, the page just left moved in the document, and a browser
 * resets every scroller inside a moved node, so its Feed came back at the top (#1982).
 */
export const sessionsInDrawOrder = (
  recent: RetainedSessionAddress[],
): RetainedSessionAddress[] =>
  [...recent].sort((first, second) => (first.key < second.key ? -1 : 1));
