import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import { useWide } from '@repo/kit/use-wide/use-wide';
import {
  type EffectCallback,
  type Href,
  router,
  useFocusEffect,
  useIsFocused,
  useNavigation,
  usePathname,
} from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import type * as React from 'react';
import { createContext, type ReactNode, use, useEffect } from 'react';
import { useServerScope } from '../server-scope';
import { backOrUp } from './back-or-up';
import { newSessionId } from './new-session';
import { returnParams } from './return-to';
import { isPage, sectionOf } from './sections';
import { sessionRoute } from './session-href';
import { pageShown, pathShown } from './shown-page';
import { upFrom } from './up';

// New Session, in the Project it was opened from when there is one, with a draft a Plugin hands it: one route draws it and the Session it becomes.
type NewSessionParams = {
  id: string;
  projectId?: string;
  draft?: string;
  returnTo?: string;
};

// `from` is the page shown, which Back returns to when it is in another section.
export function newSessionHref(
  projectId?: string,
  draft?: string,
  from?: string,
): Href {
  const params: NewSessionParams = {
    id: newSessionId,
    ...returnParams('/sessions/new', from),
  };

  if (projectId !== undefined) params.projectId = projectId;

  // useLocalSearchParams decodes every param once more, so a draft with `%2F` in it would arrive as `/`.
  if (draft !== undefined) params.draft = encodeURIComponent(draft);

  return { pathname: sessionRoute, params };
}

export { sessionHref } from './session-href';

// The Agents page in Settings; Back from it returns to the page shown when that is in another section, such as New Session.
export const agentsHref = (): Href => ({
  pathname: '/settings/agents',
  params: returnParams('/settings/agents', pageShown()),
});

// Back to the Sessions list, as Back from a Session's page goes; a wide window then shows the list with no Session open.
export function leaveForSessions(): void {
  router.dismissTo('/sessions');
}

// Sessions from a page no route answers: nothing is under it to go back to, so the list replaces it.
export function replaceWithSessions(): void {
  router.replace('/sessions');
}

// A Project's page in Settings.
export const projectHref = (name: string): Href => ({
  pathname: '/settings/projects/[name]',
  params: { name },
});

// A new Project's page in Settings.
export const projectNewHref = (): Href => '/settings/projects/new';

// A Slot's page in Settings › Plugins; a Slot id has slashes, so it travels as one param.
export const slotDetailHref = (id: string): Href => ({
  pathname: '/settings/plugins/slots/[id]',
  params: { id },
});

interface NavigateOptions {
  // Swaps out the current page, so Back skips it.
  replace?: boolean;
  // Opens the section's root list under the page when the section has no stack yet, so the page has a Back and ☰ and the section opens at its list later.
  withAnchor?: boolean;
}

export type Navigate = (href: Href, options?: NavigateOptions) => void;

const pathOf = (href: Href): string =>
  typeof href === 'string' ? href : (href.pathname ?? '');

interface Place {
  // The path of the page shown.
  shown: string;
  wide: boolean;
  serverId: string;
}

const samePageSection = (shown: string, next: string): boolean =>
  isPage(shown) && sectionOf(shown) === sectionOf(next);

// A wide window shows one page beside its section's list: another page of that section swaps out the shown one, so under it the stack keeps only the list for a narrow window's Back.
function swapsPage({ shown, wide }: Place, next: string): boolean {
  return (
    wide &&
    isPage(next) &&
    samePageSection(shown, next) &&
    !next.startsWith(`${shown}/`)
  );
}

function isSessionHref(href: Href): href is Exclude<Href, string> {
  if (typeof href === 'string') return false;

  return [
    href.pathname === sessionRoute,
    href.params?.id !== newSessionId,
  ].every(Boolean);
}

function isSessionPlace(place: Place): boolean {
  return (
    place.wide &&
    place.shown.startsWith('/sessions/') &&
    place.shown !== '/sessions/new'
  );
}

function goToOtherPage(
  href: Href,
  place: Place,
  options: NavigateOptions,
): void {
  if (options.replace || swapsPage(place, pathOf(href))) router.replace(href);
  else router.navigate(href, { withAnchor: options.withAnchor });
}

const canReuseSession = (place: Place, options: NavigateOptions): boolean =>
  !options.replace && isSessionPlace(place);

const setSessionParams = (href: Exclude<Href, string>): void =>
  router.setParams(href.params ?? {});

// Exported for a caller that reads the page shown itself, at the press.
export function go(href: Href, place: Place, options: NavigateOptions): void {
  if (canReuseSession(place, options) && isSessionHref(href)) {
    // Back must be able to recover the previous Session's Server as well as its id.
    if (href.params?.server === place.serverId) setSessionParams(href);
    else router.push(href);
  } else goToOtherPage(href, place, options);
}

// Back to the page below the shown one, as the header's Back goes; up to its section's list when nothing is below.
export function goBack(): void {
  backOrUp(router, upFrom(pathShown()));
}

// Opens a page: pushed over the shown one on a narrow window, beside the list on a wide one.
export function useNavigate(): Navigate {
  const place = {
    shown: usePathname(),
    wide: useWide(),
    serverId: useServerScope().id,
  };

  return (href, options) => go(href, place, options ?? {});
}

// The page a section opens at its root when its list sits beside the pages: a route of the section's stack, such as `accounts` or `[id]`, and that route's params.
export interface FirstPage {
  page: string;
  // Keep the object stable, since a new one opens the page again.
  params?: Record<string, string>;
}

/*
 * Asks to be told when the person tries to leave the page: a back swipe, Back, or a link.
 * While `active`, leaving waits for onBlocked, which calls `proceed` to let it go.
 */
type LeaveGuard = (
  active: boolean,
  onBlocked: (proceed: () => void) => void,
) => void;

const noLeaveGuard: LeaveGuard = () => null;

// The router holds both native and JS removal, then dispatches the held action when allowed.
const useRouterLeaveGuard: LeaveGuard = (active, onBlocked) => {
  const navigation = useNavigation();

  usePreventRemove(active, ({ data }) => {
    onBlocked(() => navigation.dispatch(data.action));
  });
};

// Without the app's router, as in a story, nothing holds a page.
const LeaveGuardContext = createContext<LeaveGuard>(noLeaveGuard);

// Without the app's router, as in a story, every screen counts as focused.
const ScreenFocusContext = createContext<() => boolean>(() => true);

function useMountedEffect(effect: EffectCallback): void {
  useEffect(() => effect(), [effect]);
}

const ScreenFocusEffectContext = createContext(useMountedEffect);

export function useScreenFocusEffect(effect: EffectCallback): void {
  use(ScreenFocusEffectContext)(effect);
}

export interface NavigationProviderProps {
  children: ReactNode;
  // The router's own, unless a story holds the page itself.
  leaveGuard?: LeaveGuard;
}

// The app's pages hold their removal through the router.
export function NavigationProvider({
  children,
  leaveGuard = useRouterLeaveGuard,
}: NavigationProviderProps): React.JSX.Element {
  return (
    <ScreenFocusContext value={useIsFocused}>
      <ScreenFocusEffectContext value={useFocusEffect}>
        <LeaveGuardContext value={leaveGuard}>{children}</LeaveGuardContext>
      </ScreenFocusEffectContext>
    </ScreenFocusContext>
  );
}

// Read at the consuming screen, whose navigator retains it when another section opens.
export function useScreenFocused(): boolean {
  const focused = use(ScreenFocusContext)();
  const visible = use(RetainedPageVisibility);

  return focused && visible;
}
