import type * as React from 'react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { fadeMilliseconds } from './arriving-text';
import { ArrivalsContext } from './markdown-arrivals';
import { ProseLine, type ProseLineProps } from './prose-line';

const sweepPacing = {
  millisecondsPerLine: 1600,
  fallbackLineWidth: 640,
  edgeEm: 4,
  maximumSpeed: 1.65,
  accelerationPerLine: 0.2,
};

function sweepDuration(distance: number, line: number): number {
  const lines = distance / line;

  const speed = Math.min(
    sweepPacing.maximumSpeed,
    1 + Math.max(0, lines - 1) * sweepPacing.accelerationPerLine,
  );

  return lines * (sweepPacing.millisecondsPerLine / speed);
}

interface Sweep {
  animation: Animation;
  from: number;
  to: number;
  // The text that was already there when this sweep began.
  prefix: number;
  startsAt: number;
}

interface Drawing {
  text: string;
  width?: number;
  sweep?: Sweep;
}

function advanceWidth(element: HTMLElement): number {
  return [...element.getClientRects()].reduce(
    (width, fragment) => width + fragment.width,
    0,
  );
}

function currentTip({ animation, from, to }: Sweep): number {
  const progress = animation.effect?.getComputedTiming().progress ?? 0;

  return from + (to - from) * progress;
}

function clearMask(element: HTMLElement): void {
  element.style.removeProperty('mask-image');
  element.style.removeProperty('mask-size');
  element.style.removeProperty('mask-repeat');
}

function setMask(element: HTMLElement, to: number, prefix: number): void {
  // The solid part keeps the prefix readable while the tip starts just past it.
  element.style.maskImage =
    'linear-gradient(to right, black calc(100% - 4em), transparent), linear-gradient(black, black)';
  element.style.maskSize = `${to}px 100%, ${prefix}px 100%`;
  element.style.maskRepeat = 'no-repeat';
}

function sweepMask(
  element: HTMLElement,
  {
    width,
    from,
    prefix,
    delay,
  }: {
    width: number;
    from: number;
    prefix: number;
    delay: number;
  },
): Sweep {
  const line =
    element.parentElement?.clientWidth || sweepPacing.fallbackLineWidth;

  const edge =
    sweepPacing.edgeEm * Number.parseFloat(getComputedStyle(element).fontSize);

  const to = width + edge;

  const duration = Math.min(
    sweepPacing.millisecondsPerLine,
    sweepDuration(Math.max(0, to - from), line),
  );

  const startsAt = performance.now() + delay;

  setMask(element, to, prefix);

  const animation = element.animate(
    [{ maskPosition: `${from - to}px 0, 0 0` }, { maskPosition: '0px 0, 0 0' }],
    { delay, duration, fill: 'both' },
  );

  animation.onfinish = (): void => {
    clearMask(element);
    animation.cancel();
  };

  return { animation, from, to, prefix, startsAt };
}

interface Reveal {
  arriving: ProseLineProps['arriving'];
  arrivals: React.ContextType<typeof ArrivalsContext>;
}

function updateDrawing(
  element: HTMLElement,
  last: React.RefObject<Drawing | null>,
  reveal: Reveal,
): void {
  const before = last.current;
  const text = element.textContent;

  if (text === before?.text) return;

  const sweep = before?.sweep;
  const active = sweep?.animation.playState === 'idle' ? undefined : sweep;
  const from = active ? currentTip(active) : (before?.width ?? 0);

  sweep?.animation.cancel();
  clearMask(element);
  last.current = nextDrawing(element, { before, active, from, text }, reveal);
}

function nextDrawing(
  element: HTMLElement,
  {
    before,
    active,
    from,
    text,
  }: {
    before: Drawing | null;
    active: Sweep | undefined;
    from: number;
    text: string;
  },
  { arriving, arrivals }: Reveal,
): Drawing {
  if (
    !arriving ||
    !matchMedia(
      '(prefers-reduced-motion: no-preference) and (forced-colors: none)',
    ).matches
  )
    return { text };

  const width = advanceWidth(element);

  const appended = before
    ? before.width !== undefined && text.startsWith(before.text)
    : arriving.marks[0] === 0;

  if (!appended || width === 0) return { text, width };

  const now = performance.now();

  const delay = Math.max(
    0,
    (active?.startsAt ?? (before ? now : arrivals.revealEnd())) - now,
  );

  // Reveal a burst's excess text immediately instead of starting a wave of overlapping sweeps.
  if (delay > fadeMilliseconds) return { text, width };

  const sweep = sweepMask(element, {
    width,
    from,
    prefix: active?.prefix ?? from,
    delay,
  });

  arrivals.setRevealEnd(
    sweep.startsAt + Number(sweep.animation.effect?.getTiming().duration),
  );

  return { text, width, sweep };
}

// The text stays in flow. One mask travels across its inline fragments in reading order.
export function ProseFade({
  arriving,
  ...line
}: ProseLineProps): React.JSX.Element {
  const arrivals = useContext(ArrivalsContext);
  // Keep the same text host when the reveal ends. History starts without a trail.
  const [keepLocaleOnAppend] = useState(arriving !== undefined);
  const span = useRef<HTMLSpanElement>(null);
  const last = useRef<Drawing>(null);

  useLayoutEffect(() => {
    const element = span.current;

    if (!element) return;

    updateDrawing(element, last, { arriving, arrivals });
  });

  return (
    <ProseLine
      {...line}
      keepLocaleOnAppend={keepLocaleOnAppend}
      wrapInline={(children) => (
        <span ref={span} className="streaming-prose">
          {children}
        </span>
      )}
    />
  );
}
