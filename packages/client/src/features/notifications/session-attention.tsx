import type { SessionCounts } from '@repo/contracts';
import { useSubscription } from '@trpc/tanstack-react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import {
  ServerConnectionsContext,
  ServerScopeContext,
} from '#features/servers';

export type SessionAttention = Pick<
  SessionCounts,
  'attention' | 'scheduledAttention'
>;

type ServerAttention = ReadonlyMap<string, SessionAttention>;

type ReportAttention = (serverId: string, counts?: SessionAttention) => void;

const noServerAttention: ServerAttention = new Map();

const ServerAttentionContext = createContext(noServerAttention);

export const useServerAttention = (): ServerAttention =>
  useContext(ServerAttentionContext);

export function useAttentionCounts(): SessionAttention {
  const counts = useServerAttention();

  return useMemo(() => {
    let attention = 0;
    let scheduledAttention = 0;

    for (const count of counts.values()) {
      attention += count.attention;
      scheduledAttention += count.scheduledAttention;
    }

    return { attention, scheduledAttention };
  }, [counts]);
}

// One live snapshot per Server regardless of which Server the Frame shows.
export function SessionAttentionProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const connections = useContext(ServerConnectionsContext);
  const ServerScope = useContext(ServerScopeContext);
  const [counts, setCounts] = useState(noServerAttention);

  const report = useCallback<ReportAttention>((id, next) => {
    setCounts((previous) => {
      const current = previous.get(id);

      if (
        current?.attention === next?.attention &&
        current?.scheduledAttention === next?.scheduledAttention
      )
        return previous;

      const updated = new Map(previous);

      if (next) updated.set(id, next);
      else updated.delete(id);

      return updated;
    });
  }, []);

  // Keep the last snapshot while a known Server reconnects. Its tab still shows its Connection state.
  const held = useMemo(
    () => new Map([...counts].filter(([id]) => connections.has(id))),
    [counts, connections],
  );

  return (
    <ServerAttentionContext.Provider value={held}>
      {ServerScope &&
        [...connections.keys()].map((id) => (
          <ServerScope key={id} serverId={id}>
            <ObserveSessionAttention id={id} report={report} />
          </ServerScope>
        ))}
      {children}
    </ServerAttentionContext.Provider>
  );
}

function ObserveSessionAttention({
  id,
  report,
}: {
  id: string;
  report: ReportAttention;
}): null {
  const trpc = useTRPC();

  const counts = useSubscription(
    trpc.session.counts.subscriptionOptions(undefined, {
      onData: ({ attention, scheduledAttention }) =>
        report(id, {
          attention,
          // Servers predating the Scheduled count include every Session in attention.
          scheduledAttention: scheduledAttention ?? 0,
        }),
    }),
  );

  useResubscribeOnReconnect(counts);
  useEffect(() => (): void => report(id), [id, report]);

  return null;
}
