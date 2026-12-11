import { useKeepAwake } from 'expo-keep-awake';

// Keeps the screen on while it is drawn, as a web view's player does not hold it on by itself.
export function StayAwake(): null {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  return null;
}
