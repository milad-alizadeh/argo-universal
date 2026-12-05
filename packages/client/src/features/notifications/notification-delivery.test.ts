import { expect, it, vi } from 'vitest';
import type { Navigate } from '#lib/product/navigation/navigation';
import {
  fakeNotificationClient,
  turnEnded,
} from '../../../mocks/notifications/notification-consumer.mocks';
import { NotificationConsumer } from './notification-consumer';
import {
  presentNotification,
  supportsNotificationDelivery,
  type PhoneNotificationPresenter,
} from './notification-delivery';

it('enables iPhone delivery and presents an unseen Turn with its local Server handle', async () => {
  const event = turnEnded('second-turn', 'second-server-id');

  if (event.type !== 'notification') throw new Error('Expected a notification');

  const handle = 'paired-server-handle';
  const server = fakeNotificationClient();
  const present = vi.fn<PhoneNotificationPresenter>().mockResolvedValue(true);
  const navigate = vi.fn<Navigate>();

  const consumer = new NotificationConsumer(server.client, (message) =>
    presentNotification({
      event: message,
      serverHandle: handle,
      navigate,
      presentOnPhone: present,
    }),
  );

  expect(supportsNotificationDelivery(present)).toBe(true);

  consumer.start();

  try {
    consumer.receive(event);
    await Promise.resolve();

    expect(present).toHaveBeenCalledWith({
      id: event.notification.id,
      title: event.notification.title,
      body: 'Turn ended',
      sessionId: event.notification.sessionId,
      serverHandle: handle,
    });
    expect(server.acknowledged).toEqual([event.notification.id]);
  } finally {
    consumer.stop();
  }
});
