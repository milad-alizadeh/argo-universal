import { type RefObject, useLayoutEffect, useRef } from 'react';
import type { FrameMotion } from '../utils/frame-timing';
import type { PaneSpan } from '../utils/pane-shift';
import {
  cancelMotion,
  type ElementFrame,
  playFrames,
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
}

function boundsFrames(
  current: CSSStyleDeclaration | undefined,
  { from, to }: PanelChange,
): Keyframe[] {
  return [
    current
      ? {
          left: current.left,
          width: current.width,
          visibility: current.visibility,
        }
      : panelFrame(from),
    panelFrame(to),
  ];
}

interface ContentSpan {
  startWidth: number;
  endWidth: number;
}

function contentFrames(
  element: HTMLElement,
  { startWidth, endWidth }: ContentSpan,
): Keyframe[] {
  /* The contents keep their open layout and follow the panel's width without rewrapping rows mid-motion. */
  const width = Math.max(1, element.offsetWidth);

  const start = Number(
    runningStyle(element)?.opacity ?? Number(startWidth > 0),
  );

  return [
    {
      transformOrigin: 'left center',
      transform: `scaleX(${startWidth / width})`,
      opacity: start,
    },
    {
      transformOrigin: 'left center',
      transform: `scaleX(${endWidth / width})`,
      opacity: Number(endWidth > 0),
    },
  ];
}

const sameSpan = (from: PaneSpan, to: PaneSpan): boolean =>
  from.offset === to.offset && from.width === to.width;

function panelFrames(
  { box, content }: PanelMotion,
  change: PanelChange,
): ElementFrame[] {
  const current = runningStyle(box);
  const bounds: ElementFrame = [box, boundsFrames(current, change)];

  if (!content) return [bounds];

  const span = {
    startWidth: current ? Number.parseFloat(current.width) : change.from.width,
    endWidth: change.to.width,
  };

  return [bounds, [content, contentFrames(content, span)]];
}

interface LayoutChange {
  from: PanelLayout;
  to: PanelLayout;
}

function trailingFrames(
  refs: TrailingPanelRefs,
  { from, to }: LayoutChange,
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
      },
    ),
    ...panelFrames(
      { box: refs.workbench.current, content: refs.cardContent.current },
      {
        from: from.workbench,
        to: to.workbench,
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
  windowWidth: number;
}

interface PriorLayout {
  layout: PanelLayout;
  key: string;
  windowWidth: number;
}

function nextFrames(
  refs: TrailingPanelRefs,
  from: PriorLayout,
  to: TrailingMotion,
): ElementFrame[] {
  if (from.key === to.transitionKey || motionPreference().matches) return [];

  return trailingFrames(refs, { from: from.layout, to: to.layout });
}

export function useTrailingPanelMotion(
  refs: TrailingPanelRefs,
  motion: TrailingMotion,
): void {
  const { layout, transitionKey, windowWidth } = motion;
  const previous = useRef({ layout, key: transitionKey, windowWidth });
  const animations = useRef<Animation[]>([]);

  useCancelOnUnmount(animations);
  useReducedMotion(animations);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { layout, key: transitionKey, windowWidth };

    if (!motion.animate || from.windowWidth !== windowWidth) {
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
    animations.current = playFrames(frames, motion.timing);
  });
}
