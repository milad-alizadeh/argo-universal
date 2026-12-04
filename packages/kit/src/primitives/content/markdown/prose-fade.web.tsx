import type * as React from 'react';
import { useContext, useLayoutEffect, useRef } from 'react';
import { ArrivalsContext } from './markdown-arrivals';
import { ProseLine, type ProseLineProps } from './prose-line';

const millisecondsPerLine = 1600;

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
  return Array.from(element.getClientRects()).reduce(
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
  const line = element.parentElement?.clientWidth || 640;
  const edge = 4 * Number.parseFloat(getComputedStyle(element).fontSize);
  const to = width + edge;
  const remaining = Math.max(0, to - from);
  const speed = Math.min(1.65, 1 + Math.max(0, remaining / line - 1) * 0.2);
  const duration = (remaining / line) * (millisecondsPerLine / speed);
  const startsAt = performance.now() + delay;

  // The solid part keeps the prefix readable while the tip starts just past it.
  element.style.maskImage =
    'linear-gradient(to right, black calc(100% - 4em), transparent), linear-gradient(black, black)';
  element.style.maskSize = `${to}px 100%, ${prefix}px 100%`;
  element.style.maskRepeat = 'no-repeat';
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

// The text stays in flow. One mask travels across its inline fragments in reading order.
export function ProseFade({
  arriving,
  ...line
}: ProseLineProps): React.JSX.Element {
  const arrivals = useContext(ArrivalsContext);
  const span = useRef<HTMLSpanElement>(null);
  const last = useRef<Drawing>(null);

  useLayoutEffect(() => {
    const element = span.current;
    if (!element) return;

    const before = last.current;
    const text = element.textContent;
    if (text === before?.text) return;

    const sweep = before?.sweep;
    const active = sweep && sweep.animation.playState !== 'idle';
    const from = active ? currentTip(sweep) : (before?.width ?? 0);
    const prefix = active ? sweep.prefix : from;
    sweep?.animation.cancel();
    clearMask(element);

    if (
      !arriving ||
      !matchMedia(
        '(prefers-reduced-motion: no-preference) and (forced-colors: none)',
      ).matches
    ) {
      last.current = { text };
      return;
    }

    const width = advanceWidth(element);
    last.current = { text, width };
    const appended = before
      ? before.width !== undefined && text.startsWith(before.text)
      : arriving.marks[0] === 0;
    if (!appended || width === 0) return;

    const now = performance.now();
    const after = active ? sweep.startsAt : before ? now : arrivals.revealEnd();
    const next = sweepMask(element, {
      width,
      from,
      prefix,
      delay: Math.max(0, after - now),
    });
    last.current = { text, width, sweep: next };
    arrivals.setRevealEnd(
      next.startsAt + Number(next.animation.effect?.getTiming().duration),
    );
  });

  return (
    <ProseLine
      {...line}
      wrapInline={(children) => (
        <span ref={span} className="streaming-prose">
          {children}
        </span>
      )}
    />
  );
}
