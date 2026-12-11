import { setBadgeCountAsync } from 'expo-notifications';
import { AppState } from 'react-native';

let badgeWrite = Promise.resolve();

// Keep a slow native write for an earlier snapshot from overriding a clear.
function publishBadge(count: number): void {
  badgeWrite = badgeWrite
    .then(async () => {
      await setBadgeCountAsync(count);
    })
    // The system can deny badge access, and support varies by launcher.
    .catch(() => {});
}

export function presentSessionBadge(count: number): () => void {
  if (AppState.currentState === 'active') publishBadge(count);

  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') publishBadge(count);
  });

  return (): void => subscription.remove();
}
