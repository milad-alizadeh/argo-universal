import { easingCurve, motionDuration } from '@repo/kit/motion';
import { useState } from 'react';
import type { LayoutChangeEvent, ViewStyle } from 'react-native';
import {
  type CSSStyle,
  cubicBezier,
  steps,
  useReducedMotion,
} from 'react-native-reanimated';
import { maximumTodoStepsHeight } from '../utils/status';

const { x1, y1, x2, y2 } = easingCurve.easeOutCubic;

const revealEasing = cubicBezier(x1, y1, x2, y2);

type RevealStyle = CSSStyle<Pick<ViewStyle, 'height' | 'opacity'>>;

interface TodosReveal {
  expanded: boolean;
  toggle: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
  style: RevealStyle;
}

/*
 * The steps show from the first frame of an opening and hide on the last frame of a closing, so nothing of them shows
 * at no height.
 */
function revealStyleOf(
  expanded: boolean,
  stepsHeight: number,
  reducedMotion: boolean,
): RevealStyle {
  return {
    height: expanded ? stepsHeight : 0,
    opacity: expanded ? 1 : 0,
    transitionProperty: ['height', 'opacity'],
    transitionDuration: reducedMotion ? 0 : motionDuration.enter,
    transitionTimingFunction: [
      revealEasing,
      steps(1, expanded ? 'jump-start' : 'jump-end'),
    ],
  };
}

export function useTodosReveal(): TodosReveal {
  const [expanded, setExpanded] = useState(false);
  const [stepsHeight, setStepsHeight] = useState(0);
  const reducedMotion = useReducedMotion();
  const toggle = (): void => setExpanded(!expanded);

  const onLayout = (event: LayoutChangeEvent): void =>
    setStepsHeight(
      Math.min(maximumTodoStepsHeight, event.nativeEvent.layout.height),
    );

  return {
    expanded,
    toggle,
    onLayout,
    style: revealStyleOf(expanded, stepsHeight, reducedMotion),
  };
}
