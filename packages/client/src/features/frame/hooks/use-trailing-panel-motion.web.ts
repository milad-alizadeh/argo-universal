import { type RefObject, useLayoutEffect, useRef } from 'react';
import type { FrameMotion } from '../utils/frame-timing';
import type { PaneSpan } from '../utils/pane-shift';
import {
  cancelMotion,
  type ElementFrame,
  playFrames,
  useCancelOnUnmount,
} from './use-frame-transition.web';

/*
 * Each panel has a holder, laid out once at its resting place, and a mover inside it that only translates, so the
 * compositor plays the whole motion and nothing lays out while it runs. The holders keep their resting visibility,
 * held visible while the panels move by an animation of their own: a `visibility` keyframe beside a transform would
 * take the transform off the compositor.
 */
export interface TrailingPanelRefs {
  inspector: RefObject<HTMLDivElement | null>;
  inspectorMover: RefObject<HTMLDivElement | null>;
  // The Workbench's clip, whose trailing edge moves with the Inspector's glass.
  clip: RefObject<HTMLDivElement | null>;
  workbench: RefObject<HTMLDivElement | null>;
  workbenchMover: RefObject<HTMLDivElement | null>;
  capsule: RefObject<HTMLDivElement | null>;
}

// Where the panels rest: the Inspector's box, where its glass's leading edge shows, and the Workbench's box.
export interface TrailingRest {
  inspector: PaneSpan;
  inspectorOpen: boolean;
  // The glass's leading edge: the open Inspector's, or past the window's edge once it has slid away.
  edge: number;
  workbench: PaneSpan;
  workbenchShown: boolean;
}

// The mover's resting translation: none while open, and off the window's edge while closed.
export const inspectorShift = (rest: TrailingRest): number =>
  rest.edge - rest.inspector.offset;

function translation(element: HTMLElement | null): number {
  if (!element) return 0;

  const { transform } = getComputedStyle(element);

  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
}

const moving = (elements: readonly (HTMLElement | null)[]): boolean =>
  elements.some((element) =>
    element
      ?.getAnimations()
      .some(
        ({ playState }) => playState === 'running' || playState === 'paused',
      ),
  );

// Where each part shows now, on screen: a running motion's place, or the last resting place.
interface ShownPlaces {
  inspector: number;
  edge: number;
  workbench: number;
  capsuleOpacity: number;
}

function shownPlaces(refs: TrailingPanelRefs, last: TrailingRest): ShownPlaces {
  const movers = [
    refs.inspectorMover.current,
    refs.clip.current,
    refs.workbenchMover.current,
    refs.capsule.current,
  ];

  if (!moving(movers))
    return {
      inspector: last.edge,
      edge: last.edge,
      workbench: last.workbench.offset,
      capsuleOpacity: Number(!last.inspectorOpen),
    };

  const edgeShift = translation(refs.clip.current);
  const capsule = refs.capsule.current;

  return {
    inspector: last.inspector.offset + translation(refs.inspectorMover.current),
    edge: last.edge + edgeShift,
    workbench:
      last.workbench.offset +
      edgeShift +
      translation(refs.workbenchMover.current),
    capsuleOpacity: capsule ? Number(getComputedStyle(capsule).opacity) : 0,
  };
}

const slide = (from: number, to: number): Keyframe[] => [
  { transform: `translateX(${from}px)` },
  { transform: `translateX(${to}px)` },
];

const holdVisible: Keyframe[] = [
  { visibility: 'visible' },
  { visibility: 'visible' },
];

// Keeps a holder showing for the motion when its panel shows at either end.
const held = (
  holder: HTMLElement | null,
  shows: boolean,
): ElementFrame[] => (shows ? [[holder, holdVisible]] : []);

/*
 * FLIP on the compositor: every part already rests at its new place; its mover starts translated back to where it
 * showed. The Workbench rides inside the edge's clip, so its own mover takes the edge's translation back out.
 */
function trailingFrames(
  refs: TrailingPanelRefs,
  shown: ShownPlaces,
  next: TrailingRest,
): ElementFrame[] {
  const edgeFrom = shown.edge - next.edge;
  const inspectorShown = shown.inspector < next.edge || next.inspectorOpen;
  const workbenchShown = shown.workbench < shown.edge || next.workbenchShown;

  return [
    [
      refs.inspectorMover.current,
      slide(shown.inspector - next.inspector.offset, inspectorShift(next)),
    ],
    [refs.clip.current, slide(edgeFrom, 0)],
    [
      refs.workbenchMover.current,
      slide(shown.workbench - next.workbench.offset - edgeFrom, 0),
    ],
    [
      refs.capsule.current,
      [
        { opacity: shown.capsuleOpacity },
        { opacity: Number(!next.inspectorOpen) },
      ],
    ],
    ...(inspectorShown ? [[refs.inspector.current, holdVisible] as const] : []),
    ...(workbenchShown ? [[refs.workbench.current, holdVisible] as const] : []),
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
  rest: TrailingRest;
  windowWidth: number;
}

const sameSpan = (a: PaneSpan, b: PaneSpan): boolean =>
  a.offset === b.offset && a.width === b.width;

const sameRest = (a: TrailingRest, b: TrailingRest): boolean =>
  a.edge === b.edge &&
  sameSpan(a.inspector, b.inspector) &&
  sameSpan(a.workbench, b.workbench) &&
  a.inspectorOpen === b.inspectorOpen &&
  a.workbenchShown === b.workbenchShown;

export function useTrailingPanelMotion(
  refs: TrailingPanelRefs,
  motion: TrailingMotion,
): void {
  const { rest, transitionKey, windowWidth } = motion;
  const previous = useRef({ rest, key: transitionKey, windowWidth });
  const animations = useRef<Animation[]>([]);

  useCancelOnUnmount(animations);
  useReducedMotion(animations);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { rest, key: transitionKey, windowWidth };

    if (sameRest(from.rest, rest)) return;

    // Read where the parts show before the motion that holds them there is cancelled.
    const shown = shownPlaces(refs, from.rest);
    cancelMotion(animations.current);
    animations.current = [];

    // A resize, a drag or a reduced-motion preference moves the panels at once.
    if (
      !motion.animate ||
      from.windowWidth !== windowWidth ||
      from.key === transitionKey ||
      motionPreference().matches
    )
      return;

    animations.current = playFrames(
      trailingFrames(refs, shown, rest),
      motion.timing,
    );
  });
}
