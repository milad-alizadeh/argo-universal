import type { DesktopAlert, DesktopAlertResult } from '@repo/contracts';

// macOS answers within a moment; no answer at all counts as not shown.
const answerMs = 5000;

/** What showing an alert needs from Electron's Notification. */
// Electron's own event, which the alert passes before macOS's reason.
export interface AlertEvent {
  preventDefault: () => void;
}

export interface SystemAlert {
  on(event: 'show' | 'click', listener: () => void): void;
  on(
    event: 'failed',
    listener: (event: AlertEvent, error: string) => void,
  ): void;
  show(): void;
}

interface ShowInput {
  alert: DesktopAlert;
  create: (alert: DesktopAlert) => SystemAlert;
  clicked: () => void;
  log: (line: string) => void;
  timeoutMs?: number;
}

/**
 * Shows `alert` and settles with what the system answered: `show` once it is on screen or in Notification
 * Center, `failed` with macOS's reason, such as an unsigned app or one the person has not allowed.
 */
export function showSystemAlert({
  alert,
  create,
  clicked,
  log,
  timeoutMs = answerMs,
}: ShowInput): Promise<DesktopAlertResult> {
  return new Promise((resolve) => {
    let settled = false;

    const settle = (result: DesktopAlertResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (!result.shown)
        log(`Notification ${alert.id} not shown: ${result.reason}`);
      resolve(result);
    };

    const timer = setTimeout(
      () => settle({ shown: false, reason: 'The system did not answer' }),
      timeoutMs,
    );

    const notification = create(alert);
    notification.on('show', () => settle({ shown: true }));
    notification.on('failed', (_event, error) =>
      settle({ shown: false, reason: error }),
    );
    notification.on('click', clicked);

    try {
      notification.show();
    } catch (error) {
      settle({
        shown: false,
        reason: error instanceof Error ? error.message : 'show() threw',
      });
    }
  });
}
