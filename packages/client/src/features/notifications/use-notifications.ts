import { useSubscription } from '@trpc/tanstack-react-query';
import { useEffect, useMemo } from 'react';
import {
  useResubscribeOnReconnect,
  useTRPC,
  useTRPCClient,
  useConnectionState,
} from '#features/connection';
import type { Navigate } from '#lib/product/navigation/navigation';
import { NotificationConsumer } from './notification-consumer';
import { supportsDesktopNotifications } from './show-desktop-notification';
import { useNotificationDelivery } from './use-delivery';

function useConsumer(navigate: Navigate): NotificationConsumer {
  const client = useTRPCClient();
  const deliver = useNotificationDelivery(navigate);

  return useMemo(
    () => new NotificationConsumer(client, deliver),
    [client, deliver],
  );
}

function useConsumerLifetime(consumer: NotificationConsumer): void {
  useEffect(() => {
    consumer.start();

    return (): void => consumer.stop();
  }, [consumer]);
}

export function useNotifications(
  sessionId: string | null,
  navigate: Navigate,
): void {
  const consumer = useConsumer(navigate);
  useConsumerLifetime(consumer);
  useConnectionLifetime(consumer);
  useReportedAttention(consumer, sessionId);
  useNotificationEvents(consumer);
}

function useConnectionLifetime(consumer: NotificationConsumer): void {
  const state = useConnectionState();
  useEffect(() => {
    if (state !== 'open') consumer.disconnected();
  }, [consumer, state]);
}

function useReportedAttention(
  consumer: NotificationConsumer,
  sessionId: string | null,
): void {
  useEffect(() => consumer.attention(sessionId), [consumer, sessionId]);
}

function useNotificationEvents(consumer: NotificationConsumer): void {
  const trpc = useTRPC();

  const subscription = useSubscription({
    ...trpc.notifications.events.subscriptionOptions({
      deliver: supportsDesktopNotifications(),
    }),
    onData: (event) => consumer.receive(event),
  });

  useResubscribeOnReconnect(subscription);
}
