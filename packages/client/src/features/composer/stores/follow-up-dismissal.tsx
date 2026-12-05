import type { ReactNode } from 'react';
import {
  createContext,
  use,
  useCallback,
  useState,
  useSyncExternalStore,
} from 'react';
import { useServerScope } from '#lib/product/server-scope';
import { rememberedSessions } from '../../../lib/product/session-memory';

type Listener = () => void;

class DismissedTurns {
  private readonly turns = new Map<string, string>();
  private readonly listeners = new Map<string, Set<Listener>>();

  public read(session: string): string | undefined {
    return this.turns.get(session);
  }

  public subscribe(session: string, listener: Listener): () => void {
    const listeners = this.listeners.get(session) ?? new Set<Listener>();

    listeners.add(listener);
    this.listeners.set(session, listeners);

    return () => {
      if (listeners.delete(listener) && listeners.size === 0)
        this.listeners.delete(session);
    };
  }

  public dismiss(session: string, turnId: string): void {
    if (this.turns.get(session) === turnId) return;

    this.turns.delete(session);
    this.turns.set(session, turnId);

    if (this.turns.size > rememberedSessions) {
      const oldest = this.turns.keys().next();

      if (!oldest.done) {
        this.turns.delete(oldest.value);
        this.notify(oldest.value);
      }
    }

    this.notify(session);
  }

  private notify(session: string): void {
    for (const listener of this.listeners.get(session) ?? []) listener();
  }
}

const FollowUpDismissals = createContext<DismissedTurns | null>(null);

// The App keeps the recent dismissals when a Session page or its Server remounts.
export function FollowUpDismissalProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const [turns] = useState(() => new DismissedTurns());

  return <FollowUpDismissals value={turns}>{children}</FollowUpDismissals>;
}

type FollowUpDismissal = {
  turnId: string | undefined;
  dismiss: (turnId: string) => void;
};

export function useFollowUpDismissal(sessionId: string): FollowUpDismissal {
  const dismissals = use(FollowUpDismissals);
  const { id } = useServerScope();

  if (!dismissals) throw new Error('Follow-up dismissal needs AppProviders');

  const session = JSON.stringify([id, sessionId]);

  const subscribe = useCallback(
    (listener: Listener) => dismissals.subscribe(session, listener),
    [dismissals, session],
  );

  const read = useCallback(
    () => dismissals.read(session),
    [dismissals, session],
  );

  return {
    turnId: useSyncExternalStore(subscribe, read, read),
    dismiss: (turnId) => dismissals.dismiss(session, turnId),
  };
}
