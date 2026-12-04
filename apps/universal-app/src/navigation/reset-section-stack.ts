import {
  CommonActions,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
} from 'expo-router/react-navigation';

type Navigation = NavigationProp<ParamListBase>;

/*
 * Carry the section's new stack in the Frame's state so Expo Router updates the current browser entry.
 * A reset dispatched to the section itself records a browser push or pop when its index changes.
 */
export function resetSectionStack(
  navigation: Pick<Navigation, 'getParent'>,
  pages: NavigationState,
): void {
  const frame = navigation.getParent();

  if (!frame) return;

  frame.dispatch(sectionStackReset(frame.getState(), pages));
}

export function sectionStackReset(
  frame: NavigationState,
  pages: NavigationState,
): ReturnType<typeof CommonActions.reset> & { target: string } {
  const routes = frame.routes.map((route) =>
    route.state?.key === pages.key ? { ...route, state: pages } : route,
  );

  return {
    ...CommonActions.reset({ ...frame, routes }),
    target: frame.key,
  };
}
