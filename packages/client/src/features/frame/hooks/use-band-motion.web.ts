import { useLayoutEffect, useRef, useState } from 'react';
import {
  type BandGeometryInput,
  movingPlace,
  titleSpan,
} from '../scaffold/band-geometry';
import type { FrameMotion } from '../utils/frame-timing';
import type { BandRef, BandRefs } from './band-motion-types';
import type { ViewElement } from './frame-slide-types';
import {
  type ElementFrame,
  cancelMotion,
  mayAnimate,
  playFrames,
  useCancelOnUnmount,
} from './use-frame-transition.web';

type Part = keyof BandRefs;

type Elements = Partial<Record<Part, HTMLElement>>;

type Positions = Partial<Record<Part, number>>;

interface BandMeasurement {
  key: string;
  title: HTMLElement | undefined;
  moving: HTMLElement | undefined;
  titleLeft: number;
  movingLeft: number;
  positions: Positions;
}

interface BandElements {
  elements: Elements;
  refs: BandRefs;
}

function createBandElements(): BandElements {
  const elements: Elements = {};

  const ref =
    (part: Part): BandRef =>
    (node: ViewElement | null): void => {
      elements[part] = node instanceof HTMLElement ? node : undefined;
    };

  return { elements, refs: { title: ref('title'), moving: ref('moving') } };
}

const laidOut = (elements: Elements): Positions => ({
  title: elements.title?.offsetLeft,
  moving: elements.moving?.offsetLeft,
});

function partFrame(
  element: HTMLElement | undefined,
  from: number | undefined,
  to: number | undefined,
): ElementFrame[] {
  if (!element || from === undefined || to === undefined || from === to)
    return [];

  return [
    [
      element,
      [
        { transform: `translateX(${from - to}px)` },
        { transform: 'translateX(0px)' },
      ],
    ],
  ];
}

const bandFrames = (
  elements: Elements,
  from: Positions,
  to: Positions,
): ElementFrame[] => [
  ...partFrame(elements.title, from.title, to.title),
  ...partFrame(elements.moving, from.moving, to.moving),
];

/*
 * FLIP: the parts take their new place at once and play back from where they were laid out, by transform
 * alone, so the title bar lays out once per change and nothing reflows while the panes move. The pinned toggles never
 * move, so they need no motion.
 */
export function useBandMotion(
  { transitionKey, animate, timing }: FrameMotion,
  geometry: BandGeometryInput,
): BandRefs {
  const [band] = useState(createBandElements);
  const playing = useRef<Animation[]>([]);
  const titleLeft = titleSpan(geometry).left;
  const moving = movingPlace(geometry);

  const movingLeft =
    'left' in moving
      ? moving.left
      : geometry.layout.width - moving.right - geometry.movingWidth;

  const last = useRef<BandMeasurement | null>(null);

  useCancelOnUnmount(playing);

  /*
   * Read the laid-out positions only when their inputs change. Reading them on
   * every commit can force layout for unrelated changes, such as a Feed update.
   */
  useLayoutEffect(() => {
    const { title, moving } = band.elements;
    const previous = last.current;

    if (
      previous?.key === transitionKey &&
      previous.title === title &&
      previous.moving === moving &&
      previous.titleLeft === titleLeft &&
      previous.movingLeft === movingLeft
    )
      return;

    const positions = laidOut(band.elements);
    last.current = {
      key: transitionKey,
      title,
      moving,
      titleLeft,
      movingLeft,
      positions,
    };

    // A resize or an unrelated render moves the parts at once.
    if (!previous || previous.key === transitionKey) return;

    cancelMotion(playing.current);
    playing.current = mayAnimate(animate)
      ? playFrames(
          bandFrames(band.elements, previous.positions, positions),
          timing,
        )
      : [];
  });

  return band.refs;
}
