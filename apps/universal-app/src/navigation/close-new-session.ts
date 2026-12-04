import { isCoreSection, sections, withoutNewSession } from '@repo/client';
import { useWide } from '@repo/client/size-class';
import type { Stack } from 'expo-router';
import {
  type NavigationProp,
  type ParamListBase,
} from 'expo-router/react-navigation';
import type { ComponentProps } from 'react';
import { resetSectionStack } from './reset-section-stack';

type PageListeners = NonNullable<
  ComponentProps<typeof Stack.Screen>['listeners']
>;

const noListeners: PageListeners = {};

type Navigation = NavigationProp<ParamListBase>;

// Drops New Session from the section's stack, which closes its empty Session.
function closeNewSession(navigation: Navigation): void {
  const pages = navigation.getState();
  const next = withoutNewSession(pages);

  if (next) resetSectionStack(navigation, { ...pages, ...next });
}

/*
 * Beside the list, on a wide window, hiding Sessions closes New Session's empty Session, as leaving the
 * section did before sections stayed mounted: the page leaves the section's stack, and the
 * list shows its empty detail again when Sessions shows. A page swapped out within the shown
 * section is gone already. The phone shell keeps New Session open.
 */
function isUnderModal(navigation: Navigation): boolean {
  const frame = navigation.getParent()?.getState();
  const next = frame?.routes[frame.index]?.name;

  return isCoreSection(next) && sections[next].widePresentation === 'modal';
}

const closeWhenSectionHidden: PageListeners = ({ navigation }) => ({
  blur: (): void => {
    if (
      navigation.getParent()?.isFocused() === false &&
      !isUnderModal(navigation)
    )
      closeNewSession(navigation);
  },
});

// The listeners for a Session's page at this width.
export const useNewSessionListeners = (): PageListeners =>
  useWide() ? closeWhenSectionHidden : noListeners;
