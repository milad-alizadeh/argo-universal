import {
  CommonActions,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
} from 'expo-router/react-navigation';

type Navigation = NavigationProp<ParamListBase>;

// Carry the section's new stack in the Frame's state so Expo Router updates the current browser entry.
// A reset dispatched to the section itself records a browser push or pop when its index changes.
export function resetSectionStack(
  navigation: Navigation,
  pages: NavigationState,
): void {
  const frame = navigation.getParent();

  if (!frame) {
    navigation.dispatch({ ...CommonActions.reset(pages), target: pages.key });
    return;
  }

  const state = frame.getState();
  const routes = state.routes.map((route) =>
    route.state?.key === pages.key ? { ...route, state: pages } : route,
  );

  frame.dispatch({
    ...CommonActions.reset({ ...state, routes }),
    target: state.key,
  });
}
