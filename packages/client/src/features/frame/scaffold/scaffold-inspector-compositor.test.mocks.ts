import { waitFor } from 'storybook/test';

// Properties the compositor animates on its own; any other property a motion changes repaints or lays out every frame.
const composited = new Set(['transform', 'opacity']);

const keyframeFields = new Set([
  'offset',
  'easing',
  'composite',
  'computedOffset',
]);

export interface PlayedMotion {
  // Each animated property that is not composited, with the element it moved.
  laidOut: string[];
  // How many distinct layout boxes each watched element took while the motion played.
  layouts: Record<string, number>;
}

// The properties whose value changes across the keyframes: a value held throughout moves nothing.
function animatedProperties(animation: Animation): string[] {
  const effect = animation.effect;

  if (animation instanceof CSSTransition || !(effect instanceof KeyframeEffect))
    return [];

  const keyframes = effect.getKeyframes();

  return [...new Set(keyframes.flatMap((keyframe) => Object.keys(keyframe)))]
    .filter((key) => !keyframeFields.has(key))
    .filter(
      (key) =>
        new Set(keyframes.map((keyframe) => String(keyframe[key]))).size > 1,
    );
}

const targetOf = (animation: Animation): Element | null => {
  const effect = animation.effect;

  return effect instanceof KeyframeEffect ? effect.target : null;
};

function laidOutProperties(animations: readonly Animation[]): string[] {
  return animations.flatMap((animation) => {
    const target = targetOf(animation);
    const name = target instanceof HTMLElement ? target.className : '?';

    return [...new Set(animatedProperties(animation))].flatMap((property) =>
      composited.has(property) ? [] : [`${property} on ${name}`],
    );
  });
}

const steps = 12;

// The element's layout box, which a transform leaves alone and a layout property moves.
const layoutBox = (element: Element): string =>
  element instanceof HTMLElement
    ? [
        element.offsetLeft,
        element.offsetTop,
        element.offsetWidth,
        element.offsetHeight,
      ].join(',')
    : '';

/*
 * Starts the action's motion, pauses it and steps it from start to end on its own clock, so a slow or hidden runner
 * cannot skip its middle. Reports the properties the motion animated off the compositor, and how many distinct layout
 * boxes each watched element took across the steps: one, when the motion lays out once and only slides.
 */
export async function playMotion(
  action: () => void,
  scope: Element,
  watched: Record<string, Element>,
): Promise<PlayedMotion> {
  const started = (): Animation[] =>
    document.getAnimations().filter((animation) => {
      const target = targetOf(animation);

      return target !== null && scope.contains(target);
    });

  action();

  const motion = await waitFor(() => {
    const animations = started();

    if (animations.length === 0)
      throw new Error('The action started no motion.');

    return animations;
  });

  for (const animation of motion) animation.pause();

  const duration = Math.max(
    ...motion.map((animation) =>
      Number(animation.effect?.getComputedTiming().endTime),
    ),
  );

  const boxes = Object.fromEntries(
    Object.keys(watched).map((name) => [name, new Set<string>()]),
  );

  try {
    for (const step of Array.from({ length: steps + 1 }).keys()) {
      for (const animation of motion)
        animation.currentTime = (duration * step) / steps;

      for (const [name, element] of Object.entries(watched))
        boxes[name]?.add(layoutBox(element));
    }
  } finally {
    for (const animation of motion) animation.cancel();
  }

  return {
    laidOut: laidOutProperties(motion),
    layouts: Object.fromEntries(
      Object.entries(boxes).map(([name, seen]) => [name, seen.size]),
    ),
  };
}
