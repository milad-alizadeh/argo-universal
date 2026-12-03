import type { AppDiagnostic } from '@repo/contracts';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import {
  observeConnectionClose,
  useConnection,
  useTRPCClient,
} from '#features/connection';
import { ConversationDiagnosticOutbox } from '../stores/conversation-diagnostic-outbox';
import { retryOnConversationPathChange } from '../stores/conversation-network-retry';
import type { ConversationConnection } from '../types/conversation-connection';

export function useConversationDiagnostics(peer: ConversationConnection): void {
  const link = useConnection();
  const client = useTRPCClient();
  const conversationId = useSyncExternalStore(
    peer.subscribe,
    peer.conversationId,
    peer.conversationId,
  );
  const outbox = useMemo(
    () =>
      new ConversationDiagnosticOutbox(
        () => link.state() === 'open',
        (report) => client.conversation.diagnostics.mutate(report),
      ),
    [client, link],
  );

  useEffect(() => {
    const unwatch = link.subscribe(outbox.ready);
    return () => {
      unwatch();
      outbox.stop();
    };
  }, [link, outbox]);

  useEffect(() => {
    if (!conversationId) return;
    const record = (event: AppDiagnostic, at = Date.now()): void =>
      outbox.record(conversationId, event, at);
    const pathChanged = retryOnConversationPathChange(link.foreground);
    const removeMedia = peer.observeDiagnostics?.((event, at) => {
      record(event, at);
      if (event.kind === 'network-path') pathChanged(event.state);
    });
    const app = (state: string): void => record({ kind: 'app-state', state });
    app(AppState.currentState ?? 'unknown');
    const appState = AppState.addEventListener('change', app);
    const sample = (): void => {
      void peer
        .packetCounts?.()
        .then((counts) => {
          if (counts && peer.conversationId() === conversationId)
            record(counts);
        })
        .catch(() => {});
    };
    const close = observeConnectionClose(link, (event) => {
      record({
        kind: 'socket-close',
        ...event,
        reason: event.reason.slice(0, 123),
      });
      sample();
    });
    let state = link.state();
    let resample: ReturnType<typeof setTimeout> | undefined;
    const unwatch = link.subscribe(() => {
      const next = link.state();
      if (next === state) return;
      state = next;
      record({ kind: 'connection', state });
      clearTimeout(resample);
      if (state === 'open') {
        sample();
        resample = setTimeout(sample, 2_000);
      }
    });
    record({ kind: 'connection', state });
    sample();
    return () => {
      clearTimeout(resample);
      removeMedia?.();
      appState.remove();
      close();
      unwatch();
    };
  }, [conversationId, link, outbox, peer]);
}
