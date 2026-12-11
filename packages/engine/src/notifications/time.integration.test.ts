import { expect, it } from 'vitest';
import {
  type NotificationApp,
  connectNotificationApp,
  startNotificationEngine,
} from '#mocks/notification-app';
import { defaultAttentionLeaseMs } from './options';

interface ManualClock {
  now: () => number;
  advance: (ms: number) => void;
}

function manualClock(): ManualClock {
  let time = 1_000_000;

  return { now: () => time, advance: (ms) => (time += ms) };
}

async function startTimed(): Promise<{
  clock: ManualClock;
  url: string;
}> {
  const clock = manualClock();

  const host = await startNotificationEngine({
    notificationOptions: { now: clock.now, retryMs: 10 },
  });

  return { clock, url: host.url };
}

async function endTurn(app: NotificationApp, text: string): Promise<void> {
  const before = app.notifications.length;
  await app.client.session.prompt.mutate({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text }],
  });
  await expect.poll(() => app.notifications.length).toBe(before + 1);
}

it('stops suppressing a Session once its attention lease has run out', async () => {
  const { clock, url } = await startTimed();
  const viewing = connectNotificationApp(url, false);
  const receiving = connectNotificationApp(url);
  await Promise.all([viewing.ready, receiving.ready]);
  await viewing.client.notifications.attention.mutate({
    sessionId: 'session-1',
  });
  clock.advance(defaultAttentionLeaseMs);
  await endTurn(receiving, 'Lease lapsed');
  expect(receiving.notifications[0]).toMatchObject({
    kind: 'turn_ended',
    sessionId: 'session-1',
  });
});
