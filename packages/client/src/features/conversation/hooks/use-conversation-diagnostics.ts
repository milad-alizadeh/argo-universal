import type { AppDiagnostic } from '@repo/contracts';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import {
  observeConnectionClose,
  useConnection,
  useTRPCClient,
  type Connection,
} from '#features/connection';
import { ConversationDiagnosticOutbox } from '../stores/conversation-diagnostic-outbox';
import { retryOnConversationPathChange } from '../stores/conversation-network-retry';
import type { ConversationConnection } from '../types/conversation-connection';

type RecordDiagnostic = (event: AppDiagnostic, at?: number) => void;

const closeReasonLimit = 123;

const packetSampleDelayMs = 2_000;

// Avoid hammering RTCPeerConnection.getStats() during rapid connection flaps.
const minPacketSampleIntervalMs = 5_000;

function observeTransport(
  link: Connection,
  record: RecordDiagnostic,
  sample: () => void,
): () => void {
  const close = observeConnectionClose(link, (event) => {
    record({
      kind: 'socket-close',
      ...event,
      reason: event.reason.slice(0, closeReasonLimit),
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
      resample = setTimeout(sample, packetSampleDelayMs);
    }
  });

  record({ kind: 'connection', state });
  sample();

  return (): void => {
    clearTimeout(resample);
    close();
    unwatch();
  };
}

function packetSampler(
  peer: ConversationConnection,
  conversationId: string,
  record: RecordDiagnostic,
): () => void {
  let lastSampleAt = 0;

  return (): void => {
    const now = Date.now();

    if (lastSampleAt > 0 && now - lastSampleAt < minPacketSampleIntervalMs)
      return;

    lastSampleAt = now;
    void peer
      .packetCounts?.()
      .then((counts) => {
        if (counts && peer.conversationId() === conversationId) record(counts);
      })
      .catch(() => {});
  };
}

function observePeer(
  peer: ConversationConnection,
  link: Connection,
  record: RecordDiagnostic,
): () => void {
  const pathChanged = retryOnConversationPathChange(link.networkChanged);

  const removeMedia = peer.observeDiagnostics?.((event, at) => {
    record(event, at);

    if (event.kind === 'network-path') pathChanged(event.state);
  });

  const app = (state: string): void => record({ kind: 'app-state', state });
  app(AppState.currentState ?? 'unknown');
  const appState = AppState.addEventListener('change', app);

  return (): void => {
    removeMedia?.();
    appState.remove();
  };
}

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

    return (): void => {
      unwatch();
      outbox.stop();
    };
  }, [link, outbox]);

  useEffect(() => {
    if (!conversationId) return;

    const record = (event: AppDiagnostic, at = Date.now()): void =>
      outbox.record(conversationId, event, at);

    const stopPeer = observePeer(peer, link, record);

    const stopTransport = observeTransport(
      link,
      record,
      packetSampler(peer, conversationId, record),
    );

    return (): void => {
      stopTransport();
      stopPeer();
    };
  }, [conversationId, link, outbox, peer]);
}
