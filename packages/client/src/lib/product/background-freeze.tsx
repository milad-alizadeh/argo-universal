import { type ReactNode, useSyncExternalStore } from 'react';
import { Freeze } from 'react-freeze';
import { AppState } from 'react-native';

const subscribe = (changed: () => void): (() => void) => {
  const subscription = AppState.addEventListener('change', changed);

  return (): void => subscription.remove();
};

const inBackground = (): boolean => AppState.currentState === 'background';

/*
 * While the App is in the background, a locked phone in a Conversation among them, the screens under this draw
 * nothing: the cache still takes every update, and one draw catches up when the App comes back. React Native Screens
 * freezes a blurred screen the same way. An inactive App, behind Control Center or a permission prompt, still shows and
 * keeps drawing.
 *
 * It goes around a page, never around a navigator: freezing hides the tree as Suspense does, which runs its layout
 * effects' cleanup, and Expo Router unregisters a navigator in one. The App then lost its place and came back on the
 * Sessions list.
 */
export function BackgroundFreeze({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const frozen = useSyncExternalStore(subscribe, inBackground, () => false);

  return <Freeze freeze={frozen}>{children}</Freeze>;
}
