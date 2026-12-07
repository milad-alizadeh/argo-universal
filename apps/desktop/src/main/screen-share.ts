// Where a Screen share's requests arrive and where a lock is told: Electron in the App, a fake in a test.
export type ScreenSharePort = {
  // The handler Electron calls only when the system picker cannot be shown.
  onFallbackRequest: (listener: (refuse: () => void) => void) => void;
  onLock: (listener: () => void) => void;
  tellLocked: () => void;
};

/*
 * A Screen share is asked through the macOS system picker, which asks the person every time (ADR-0064, proposed).
 * Electron calls the fallback only when that picker cannot be shown; main then refuses, so nothing is shared without
 * the system's ask. A locked screen ends every share.
 */
export function answerScreenShareRequests(port: ScreenSharePort): void {
  port.onFallbackRequest((refuse) => refuse());
  port.onLock(() => port.tellLocked());
}
