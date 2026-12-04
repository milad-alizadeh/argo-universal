import type { AppProviders } from '@repo/client';
import { useNavigationContainerRef, useRouter } from 'expo-router';
import type { NavigationState } from 'expo-router/react-navigation';
import { useCallback, type ComponentProps } from 'react';
import { sectionStackReset } from './reset-section-stack';

type OpenSessions = NonNullable<
  ComponentProps<typeof AppProviders>['onShowSessions']
>;

function frameOf(state: NavigationState): NavigationState | undefined {
  for (const route of state.routes) {
    if (route.state?.stale !== false) continue;

    if (route.name === '(frame)') return route.state;

    const frame = frameOf(route.state);

    if (frame) return frame;
  }

  return undefined;
}

function settingsReset(
  state: NavigationState,
): ReturnType<typeof sectionStackReset> | null {
  const frame = frameOf(state);
  const settings = frame?.routes.find(({ name }) => name === 'settings')?.state;

  if (!frame || settings?.stale !== false || settings.routes.length < 2)
    return null;

  const routes = settings.routes.slice(0, 1);

  return sectionStackReset(frame, { ...settings, index: 0, routes });
}

export function useOpenServerSessions(): OpenSessions {
  const navigation = useNavigationContainerRef();
  const router = useRouter();

  return useCallback(
    (reason) => {
      // Pair again keeps Settings mounted, even if its modal closed while approval was pending.
      if (reason === 'paired-again') {
        const reset = settingsReset(navigation.getRootState());

        if (reset) navigation.dispatch(reset);
      }

      router.replace('/sessions');
    },
    [navigation, router],
  );
}
