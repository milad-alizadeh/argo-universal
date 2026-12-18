import { useState } from 'react';
import type { LayoutChangeEvent, ViewStyle } from 'react-native';
import { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import { cssBezier } from '../../../bezier-easing';
import { easingCurve } from '../../../motion';
import { duration } from './collapsible-context';

const heightEasing = cssBezier(easingCurve.easeInOutQuad);

interface NativeVisibility {
  open: boolean;
  forceMount?: boolean;
}

export interface NativeContentMotion {
  mounted: boolean;
  style: CSSStyle<ViewStyle>;
  onLayout: (event: LayoutChangeEvent) => void;
  // The height's transition has ended: closed content unmounts unless it is forced to stay.
  onSettled: () => void;
}

interface NativeMount {
  mounted: boolean;
  measured: number;
  measure: (height: number) => void;
  unmount: () => void;
}

function isInitiallyMounted(visibility: NativeVisibility): boolean {
  return visibility.open || !!visibility.forceMount;
}

function useNativeMount(visibility: NativeVisibility): NativeMount {
  const [measured, setMeasured] = useState(0);
  const [mounted, setMounted] = useState(isInitiallyMounted(visibility));

  if (visibility.open && !mounted) setMounted(true);

  return {
    mounted,
    measured,
    measure: setMeasured,
    unmount: (): void => {
      if (isInitiallyMounted(visibility)) return;
      setMeasured(0);
      setMounted(false);
    },
  };
}

interface Toggling {
  eases: boolean;
  settle: () => void;
}

/*
 * Only an open or a close eases; content that grows while open follows at once. A close with nothing measured,
 * or under Reduce Motion, has no transition to wait for, so it unmounts straight away.
 */
function useToggling(open: boolean, mount: NativeMount): Toggling {
  const reducedMotion = useReducedMotion();
  const [shownOpen, setShownOpen] = useState(open);
  const [eases, setEases] = useState(false);

  if (open !== shownOpen) {
    const moves = !reducedMotion && (open || mount.measured > 0);

    setShownOpen(open);
    setEases(moves);

    if (!moves) mount.unmount();
  }

  return { eases, settle: () => setEases(false) };
}

const heightStyle = (
  open: boolean,
  measured: number,
  eases: boolean,
): CSSStyle<ViewStyle> => ({
  height: open ? measured : 0,
  overflow: 'hidden',
  transitionProperty: 'height',
  transitionDuration: eases ? duration : 0,
  transitionTimingFunction: heightEasing,
});

export function useNativeContentMotion(
  visibility: NativeVisibility,
): NativeContentMotion {
  const mount = useNativeMount(visibility);
  const toggling = useToggling(visibility.open, mount);

  return {
    mounted: mount.mounted,
    style: heightStyle(visibility.open, mount.measured, toggling.eases),
    onLayout: (event) => mount.measure(event.nativeEvent.layout.height),
    onSettled: () => {
      toggling.settle();
      mount.unmount();
    },
  };
}
