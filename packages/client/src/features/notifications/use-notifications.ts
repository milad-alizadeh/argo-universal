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
import type { PhoneNotificationPresenter } from './notification-delivery';
import { useNotificationDelivery } from './use-delivery';

function useConsumerLifetime(consumer: NotificationConsumer): void {
  useEffect(() => {
    consumer.start();

    return (): void => consumer.stop();
  }, [consumer]);
}

export function useNotifications(
  sessionId: string | null,
  navigate: Navigate,
  presentOnPhone?: PhoneNotificationPresenter,
): void {
  const client = useTRPCClient();
  const { show, supported } = useNotificationDelivery(navigate, presentOnPhone);

  const consumer = useMemo(
    () => new NotificationConsumer(client, show),
    [client, show],
  );

  useConsumerLifetime(consumer);
  useConnectionLifetime(consumer);
  useReportedAttention(consumer, sessionId);
  useNotificationEvents(consumer, supported);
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

function useNotificationEvents(
  consumer: NotificationConsumer,
  deliver: boolean,
): void {
  const trpc = useTRPC();

  const subscription = useSubscription({
    ...trpc.notifications.events.subscriptionOptions({
      deliver,
    }),
    onData: (event) => consumer.receive(event),
  });

  useResubscribeOnReconnect(subscription);
}
