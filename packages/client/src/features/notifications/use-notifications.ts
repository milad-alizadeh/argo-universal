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
import {
  type PhoneNotificationPresenter,
  useNotificationDelivery,
} from './use-delivery';

function useConsumer(
  navigate: Navigate,
  presentOnPhone?: PhoneNotificationPresenter,
): NotificationConsumer {
  const client = useTRPCClient();
  const deliver = useNotificationDelivery(navigate, presentOnPhone);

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
  presentOnPhone?: PhoneNotificationPresenter,
): void {
  const consumer = useConsumer(navigate, presentOnPhone);
  useConsumerLifetime(consumer);
  useConnectionLifetime(consumer);
  useReportedAttention(consumer, sessionId);
  useNotificationEvents(
    consumer,
    presentOnPhone !== undefined || supportsDesktopNotifications(),
  );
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
