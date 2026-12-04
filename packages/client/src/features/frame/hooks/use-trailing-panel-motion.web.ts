import { cssTransition } from '@repo/kit/motion';
import { type RefObject, useLayoutEffect, useRef } from 'react';
import type { FrameMotion } from '../utils/frame-timing';
import type { PaneSpan } from '../utils/pane-shift';
import {
  cancelMotion,
  type ElementFrame,
  useCancelOnUnmount,
} from './use-frame-transition.web';

interface PanelMotion {
  box: HTMLElement | null;
  content: HTMLElement | null;
}

export interface TrailingPanelRefs {
  inspector: RefObject<HTMLDivElement | null>;
  workbench: RefObject<HTMLDivElement | null>;
  capsule: RefObject<HTMLDivElement | null>;
  inspectorContent: RefObject<HTMLDivElement | null>;
  cardContent: RefObject<HTMLElement | null>;
}

interface PanelLayout {
  inspector: PaneSpan;
  workbench: PaneSpan;
}

// Give content its full width during each fade. Both panel spans move in the middle of the same timeline.
const fadeOutEnd = 0.15;

const fadeInStart = 0.85;

function runningStyle(
  element: HTMLElement | null,
): CSSStyleDeclaration | undefined {
  const running = element
    ?.getAnimations()
    .some(
      ({ playState, pending }) =>
        playState === 'running' || playState === 'paused' || pending,
    );

  return running && element ? getComputedStyle(element) : undefined;
}

const shown = ({ width }: PaneSpan): boolean => width > 0;

const panelFrame = ({ offset, width }: PaneSpan): Keyframe => ({
  left: `${offset}px`,
  width: `${width}px`,
  visibility: width > 0 ? 'visible' : 'hidden',
});

interface PanelChange {
  from: PaneSpan;
  to: PaneSpan;
  easing: string;
}

function boundsFrames(
  element: HTMLElement | null,
  { from, to, easing }: PanelChange,
): Keyframe[] {
  // An interrupted animation still owns both coordinates until this batch replaces it.
  const current = runningStyle(element);

  const start = current
    ? {
        left: current.left,
        width: current.width,
        visibility: current.visibility,
      }
    : panelFrame(from);

  const end = panelFrame(to);

  return [
    start,
    { ...start, offset: fadeOutEnd, easing },
    { ...end, offset: fadeInStart },
    end,
  ];
}

function contentFrames(
  element: HTMLElement | null,
  { from, to }: PanelChange,
): Keyframe[] {
  const start = Number(runningStyle(element)?.opacity ?? Number(shown(from)));

  if (!shown(to))
    return [
      { opacity: start },
      { opacity: 0, offset: fadeOutEnd },
      { opacity: 0 },
    ];

  if (!shown(from) || start < 1)
    return [
      { opacity: start },
      { opacity: start, offset: fadeInStart },
      { opacity: 1 },
    ];

  return [{ opacity: start }, { opacity: 1 }];
}

const sameSpan = (from: PaneSpan, to: PaneSpan): boolean =>
  from.offset === to.offset && from.width === to.width;

const panelFrames = (
  panel: PanelMotion,
  change: PanelChange,
): ElementFrame[] => [
  [panel.box, boundsFrames(panel.box, change)],
  [panel.content, contentFrames(panel.content, change)],
];

interface LayoutChange {
  from: PanelLayout;
  to: PanelLayout;
  easing: string;
}

function trailingFrames(
  refs: TrailingPanelRefs,
  { from, to, easing }: LayoutChange,
): ElementFrame[] {
  const capsule = refs.capsule.current;

  const capsuleOpacity =
    runningStyle(capsule)?.opacity ?? Number(!shown(from.inspector));

  return [
    ...panelFrames(
      { box: refs.inspector.current, content: refs.inspectorContent.current },
      {
        from: from.inspector,
        to: to.inspector,
        easing,
      },
    ),
    ...panelFrames(
      { box: refs.workbench.current, content: refs.cardContent.current },
      {
        from: from.workbench,
        to: to.workbench,
        easing,
      },
    ),
    [
      capsule,
      [{ opacity: capsuleOpacity }, { opacity: Number(!shown(to.inspector)) }],
    ],
  ];
}

const motionPreference = (): MediaQueryList =>
  matchMedia('(prefers-reduced-motion: reduce)');

function useReducedMotion(animations: RefObject<Animation[]>): void {
  useLayoutEffect(() => {
    const preference = motionPreference();

    const reduce = ({ matches }: MediaQueryListEvent): void => {
      if (matches) cancelMotion(animations.current);
    };

    preference.addEventListener('change', reduce);

    return (): void => preference.removeEventListener('change', reduce);
  }, [animations]);
}

interface TrailingMotion extends FrameMotion {
  layout: PanelLayout;
}

interface PriorLayout {
  layout: PanelLayout;
  key: string;
}

function nextFrames(
  refs: TrailingPanelRefs,
  from: PriorLayout,
  to: TrailingMotion,
): ElementFrame[] {
  if (from.key === to.transitionKey || motionPreference().matches) return [];

  const { duration, curve } = to.timing;

  return trailingFrames(refs, {
    from: from.layout,
    to: to.layout,
    easing: cssTransition(duration, curve).easing,
  });
}

export function useTrailingPanelMotion(
  refs: TrailingPanelRefs,
  motion: TrailingMotion,
): void {
  const { layout, transitionKey } = motion;
  const previous = useRef({ layout, key: transitionKey });
  const animations = useRef<Animation[]>([]);

  useCancelOnUnmount(animations);
  useReducedMotion(animations);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { layout, key: transitionKey };

    if (!motion.animate) {
      cancelMotion(animations.current);

      return;
    }

    if (
      sameSpan(from.layout.inspector, layout.inspector) &&
      sameSpan(from.layout.workbench, layout.workbench)
    )
      return;

    const frames = nextFrames(refs, from, motion);

    cancelMotion(animations.current);
    animations.current = frames.flatMap(([element, keyframes]) =>
      element
        ? [element.animate(keyframes, { duration: motion.timing.duration })]
        : [],
    );
  });
}
