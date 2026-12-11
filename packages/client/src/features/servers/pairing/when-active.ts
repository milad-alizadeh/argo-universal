// The part of React Native's AppState this reads, handed in so it runs under Node.
export type AppPresence = {
  readonly currentState?: string | null;
  addEventListener: (
    type: 'change',
    listener: (state: string) => void,
  ) => { remove: () => void };
};

const isAway = (state: AppPresence['currentState']): boolean =>
  state === 'background' || state === 'inactive';

/*
 * Runs now, or once the App is next on screen; the answer cancels a run that has not happened.
 * Pairing ends by leaving the page, and iOS never dismisses a SwiftUI alert whose page is removed while the App is away: "Waiting for approval" stays over the Sessions.
 */
export function whenActive(app: AppPresence, run: () => void): () => void {
  if (!isAway(app.currentState)) {
    run();

    return (): void => undefined;
  }

  const subscription = app.addEventListener('change', (state) => {
    if (state !== 'active') return;
    subscription.remove();
    run();
  });

  return (): void => subscription.remove();
}
