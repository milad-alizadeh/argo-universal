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
  // How many times each watched element changed size while the motion played.
  resizes: Record<string, number>;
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

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

// Counts each element's size changes; the first report, on observing, is not counted.
async function watchSizes(
  watched: Record<string, Element>,
): Promise<{ resizes: Record<string, number>; stop: () => void }> {
  const names = new Map(
    Object.entries(watched).map(([name, el]) => [el, name]),
  );

  const resizes = Object.fromEntries(
    Object.keys(watched).map((name) => [name, 0]),
  );

  let counting = false;

  const observer = new ResizeObserver((entries) => {
    if (!counting) return;

    for (const { target } of entries) {
      const name = names.get(target);

      if (name) resizes[name] = (resizes[name] ?? 0) + 1;
    }
  });

  for (const element of names.keys()) observer.observe(element);
  await nextFrame();
  await nextFrame();
  counting = true;

  return { resizes, stop: () => observer.disconnect() };
}

/*
 * Plays the action's whole motion on the real clock and reports what it laid out: the properties it animated off the
 * compositor, and every watched element's size changes. A motion on transform and opacity alone lays out once, as it
 * starts, and never again while it plays.
 */
export async function playMotion(
  action: () => void,
  scope: Element,
  watched: Record<string, Element>,
): Promise<PlayedMotion> {
  const sizes = await watchSizes(watched);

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

  await Promise.all(
    motion.map((animation) =>
      animation.finished.then(
        () => true,
        () => false,
      ),
    ),
  );
  await nextFrame();
  sizes.stop();

  return { laidOut: laidOutProperties(motion), resizes: sizes.resizes };
}
