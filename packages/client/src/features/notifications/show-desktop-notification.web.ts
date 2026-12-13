import type {
  DesktopAlert,
  DesktopAlertResult,
  DesktopBridge,
  NotificationEvent,
  NotificationTest,
} from '@repo/contracts';
import type { DesktopNotificationRoute } from './desktop-notification-route';
import { notificationBody } from './notification-body';

declare global {
  interface Window {
    argo?: DesktopBridge;
  }
}

type AppAlerts = NonNullable<DesktopBridge['notifications']>;

const hasDesktopWindow = (bridge: DesktopBridge | undefined): boolean =>
  typeof bridge?.window?.show === 'function';

export const supportsDesktopNotifications = (): boolean =>
  hasDesktopWindow(globalThis.window?.argo) &&
  typeof Notification !== 'undefined';

// The desktop app shows alerts itself, so the page learns whether the system showed them.
const appAlerts = (): AppAlerts | undefined =>
  globalThis.window?.argo?.notifications;

function alertOf(event: NotificationEvent): DesktopAlert {
  const thread = `${event.serverId}:${event.sessionId}`;

  return {
    id:
      event.kind === 'input_requested'
        ? `${thread}:${event.requestId}`
        : thread,
    title: event.title,
    body: notificationBody(event.kind),
    silent: event.kind === 'turn_ended',
  };
}

// What each alert the app showed opens when clicked, by alert id.
const clicks = new Map<string, () => void>();

// The desktop bridge lives as long as the page, so each is listened to once.
const listening = new WeakSet<AppAlerts>();

function listenForClicks(alerts: AppAlerts): void {
  if (listening.has(alerts)) return;
  listening.add(alerts);
  alerts.onClick((id) => {
    const click = clicks.get(id);
    clicks.delete(id);
    click?.();
  });
}

async function showThroughApp(
  alerts: AppAlerts,
  alert: DesktopAlert,
  click?: () => void,
): Promise<DesktopAlertResult> {
  listenForClicks(alerts);

  if (click) clicks.set(alert.id, click);

  const result = await alerts.show(alert).catch((): DesktopAlertResult => ({
    shown: false,
    reason: 'The desktop app could not show it',
  }));

  if (!result.shown) clicks.delete(alert.id);

  return result;
}

function showInPage(
  alert: DesktopAlert,
  click?: (close: () => void) => void,
): DesktopAlertResult {
  if (Notification.permission === 'denied')
    return { shown: false, reason: 'The browser blocks notifications' };

  try {
    const notification = new Notification(alert.title, {
      body: alert.body,
      silent: alert.silent,
      tag: alert.id,
    });

    if (click)
      notification.onclick = (): void => click(() => notification.close());

    return { shown: true };
  } catch {
    return { shown: false, reason: 'The browser could not show it' };
  }
}

export function showDesktopNotification(
  event: NotificationEvent,
  serverId: string,
  open: (route: DesktopNotificationRoute) => void,
): boolean | Promise<boolean> {
  const route = (): void => {
    window.argo?.window.show();
    open({
      serverId,
      sessionId: event.sessionId,
      ...(event.kind === 'input_requested' && { requestId: event.requestId }),
    });
  };

  const alerts = appAlerts();

  if (alerts)
    return showThroughApp(alerts, alertOf(event), route).then(
      ({ shown }) => shown,
    );

  return showInPage(alertOf(event), (close) => {
    route();
    close();
  }).shown;
}

/** Shows a Server's test alert and says whether the system showed it. */
export function showDesktopTest(
  test: NotificationTest,
): Promise<DesktopAlertResult> {
  const alert = {
    id: test.id,
    title: test.title,
    body: test.body,
    silent: false,
  };

  const alerts = appAlerts();

  return alerts
    ? showThroughApp(alerts, alert)
    : Promise.resolve(showInPage(alert));
}
