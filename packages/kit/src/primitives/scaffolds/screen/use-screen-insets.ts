import { useCallback, useState } from 'react';
import { Platform, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFloatingHeaderHeight } from '#kit/floating-header';
import { hasLiquidGlass } from '#kit/native-header';
import type { ClaimScroll } from '#kit/screen-scroll';
import { screenInsets } from './screen-insets';
import type { ScreenHeaderPlanned } from './screen-props';

interface PageLayout {
  style?: ViewStyle;
  claim: ClaimScroll | null;
}

/*
 * Sheet pages, list columns and previews have their own frame. Only a
 * navigator entry reaches the device edges.
 */
export function useScreenInsets(
  props: Pick<ScreenHeaderPlanned, 'plan' | 'edges' | 'immersive' | 'footer'>,
): PageLayout {
  const { top, bottom } = useSafeAreaInsets();
  const header = useFloatingHeaderHeight();
  const [scrolls, setScrolls] = useState(0);

  const claim = useCallback(() => {
    setScrolls((count) => count + 1);

    return (): void => setScrolls((count) => count - 1);
  }, []);

  if (!props.plan.stackEntry || Platform.OS === 'web') return { claim: null };
  const stack = props.plan.site === 'stack';

  const style = screenInsets({
    top,
    bottom,
    stack,
    floatingHeader: hasLiquidGlass ? header : undefined,
    edges: props.edges,
    immersive: props.immersive,
    footer: Boolean(props.footer),
    automatic: scrolls > 0,
  });

  return {
    style,
    claim: Platform.OS === 'ios' && stack && !props.edges ? claim : null,
  };
}
