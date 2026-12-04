import type { ReactNode } from 'react';
import { createContext, use, useState } from 'react';
import { useServerScope } from '#lib/product/server-scope';
import { rememberedSessions } from '../../../lib/product/session-memory';

type DismissedTurns = ReadonlyMap<string, string>;

interface Dismissals {
  turns: DismissedTurns;
  dismiss: (session: string, turnId: string) => void;
}

const FollowUpDismissals = createContext<Dismissals | null>(null);

function remember(
  turns: DismissedTurns,
  session: string,
  turnId: string,
): DismissedTurns {
  if (turns.get(session) === turnId) return turns;

  const next = new Map(turns);
  next.delete(session);
  next.set(session, turnId);

  if (next.size > rememberedSessions) {
    const oldest = next.keys().next();

    if (!oldest.done) next.delete(oldest.value);
  }

  return next;
}

// The App keeps the recent dismissals when a Session page or its Server remounts.
export function FollowUpDismissalProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const [turns, setTurns] = useState<DismissedTurns>(() => new Map());

  return (
    <FollowUpDismissals
      value={{
        turns,
        dismiss: (session, turnId) =>
          setTurns((current) => remember(current, session, turnId)),
      }}
    >
      {children}
    </FollowUpDismissals>
  );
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

  return {
    turnId: dismissals.turns.get(session),
    dismiss: (turnId) => dismissals.dismiss(session, turnId),
  };
}
