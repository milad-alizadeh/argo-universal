import {
  sessionRowSlotId,
  slotItemsListLimit,
} from '@repo/contracts/plugins/wire';
import { skipToken, useQueries, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useMemo, useState } from 'react';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import type {
  SessionRowPlugins,
  SessionsListPlugins,
} from '#features/sessions';
import { useSlotChoices } from '#features/settings';
import { useServerScope } from '#lib/product/server-scope';
import {
  keepRowAnswers,
  rowAnswerQuery,
  type RowContext,
} from '../utils/session-row-cache';
import { sentDrawing } from '../utils/session-row-drawing';
import type { SentItems } from '../utils/slot-items';
import { useDrawnSessions } from './use-drawn-sessions';
import { usePluginEntries } from './use-plugin-entries';
import { usePluginLookup } from './use-plugin-names';
import type { RowSession } from './use-session-row-answers';
import { useAppFocused } from './use-slot-items';

const bySessionId = (a: RowSession, b: RowSession): number =>
  a.sessionId.localeCompare(b.sessionId);

function rowsIn(
  sessions: ReadonlyMap<string, RowContext>,
  ids: Iterable<string>,
): RowContext[] {
  return [...ids].flatMap((id) => sessions.get(id) ?? []);
}

// Reordering the same rows leaves the tRPC key alone.
function useRowSubscription(contexts: RowContext[]): void {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const { id: serverId } = useServerScope();
  const focused = useAppFocused();

  const options = trpc.plugins.slotItems.subscriptionOptions(
    focused && contexts.length
      ? { slotId: sessionRowSlotId, contexts }
      : skipToken,
  );

  const subscription = useSubscription({
    ...options,
    // The reply is for the contexts this subscription sent, even if a later window is already rendering.
    subscribe: (handlers) =>
      options.subscribe({
        ...handlers,
        onData: (items) => {
          keepRowAnswers({ client: cache, serverId }, contexts, items);
          handlers.onData?.(items);
        },
      }),
  });

  useResubscribeOnReconnect(subscription);
}

function useRowDrawing(): (
  answer: SentItems | null,
) => SessionRowPlugins | null {
  const choices = useSlotChoices(sessionRowSlotId);
  const lookup = usePluginLookup();
  const { plugins } = usePluginEntries();

  return useMemo(() => {
    const hidden = [
      ...choices.hidden,
      ...(plugins ?? []).flatMap(({ enabled, manifest }) =>
        enabled ? [] : [manifest.id],
      ),
    ];

    const draw = sentDrawing({ hidden }, lookup);

    return (answer: SentItems | null) => draw(answer ?? undefined) ?? null;
  }, [choices, lookup, plugins]);
}

function useRows(
  contexts: RowContext[],
): ReadonlyMap<string, SessionRowPlugins> {
  const draw = useRowDrawing();
  const { id: serverId } = useServerScope();

  const rows = useQueries({
    queries: contexts.map((context) => ({
      ...rowAnswerQuery(serverId, context),
      select: draw,
    })),
    combine: (answers) =>
      Object.fromEntries(
        contexts.flatMap(({ sessionId }, index) => {
          const data = answers[index]?.data;

          return data ? [[sessionId, data] as const] : [];
        }),
      ),
  });

  return useMemo(() => new Map(Object.entries(rows)), [rows]);
}

type RowPlugins = Pick<SessionsListPlugins, 'rows' | 'onRowsDrawn'>;

const noRows: readonly string[] = [];

/*
 * Rows draw their cached answers as they enter the window. Only the settled window
 * asks the Server, through one bounded subscription (ADR-0035 and ADR-0052).
 */
export function useSessionRowPlugins(
  sessions: readonly RowSession[],
): RowPlugins {
  const { drawn, onRowsDrawn: settle } = useDrawnSessions();
  const [visible, setVisible] = useState(noRows);

  const byId = useMemo(
    () =>
      new Map(
        sessions.map(({ sessionId, projectId }) => [
          sessionId,
          { sessionId, projectId },
        ]),
      ),
    [sessions],
  );

  const onRowsDrawn = useCallback(
    (sessionIds: readonly string[]) => {
      setVisible(sessionIds);
      settle(sessionIds);
    },
    [settle],
  );

  const asked = useMemo(
    () => rowsIn(byId, drawn).sort(bySessionId).slice(0, slotItemsListLimit),
    [byId, drawn],
  );

  const observed = useMemo(() => rowsIn(byId, visible), [byId, visible]);

  useRowSubscription(asked);

  const rows = useRows(observed);

  return useMemo(() => ({ rows, onRowsDrawn }), [rows, onRowsDrawn]);
}
