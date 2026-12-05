import { useNavigationState } from 'expo-router/react-navigation';
import { createContext, use } from 'react';
import { useWide } from './use-wide/use-wide';

// A retained page stays mounted while another page in the same route is shown.
export const RetainedPageVisibility = createContext(true);

// The app and stacked previews supply the router's hook. A preview alone is focused.
export const PageFocusHook = createContext<() => boolean>(() => true);

// The top page of the stack the Frame keeps drawn under its modal.
export const ModalBackdropPage = createContext(false);

// A stack's local top is still the page it draws when its parent navigator loses focus.
export function useStackBackdropPage(
  routeKey: string,
  backdrop: boolean,
): boolean {
  const top = useNavigationState((state) => state.routes[state.index]?.key);

  return backdrop && routeKey === top;
}

// A page behind a modal is still drawn, but it no longer has navigation focus.
export function usePageFocused(): boolean {
  const focused = use(PageFocusHook)();

  return use(RetainedPageVisibility) && focused;
}

// The Frame's Places stay with the drawn page, including while a modal is above it.
export function useDrawnPage(): boolean {
  const focused = use(PageFocusHook)();
  const backdrop = use(ModalBackdropPage);

  return use(RetainedPageVisibility) && (focused || backdrop);
}

export function useIsShownPage(): boolean {
  const wide = useWide();

  return useDrawnPage() && wide;
}
