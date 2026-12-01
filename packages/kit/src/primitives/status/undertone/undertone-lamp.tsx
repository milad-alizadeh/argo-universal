import type * as React from 'react';
import { useEffect, useRef, type CSSProperties, type RefCallback } from 'react';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import {
  type LampPicture,
  type LampProps,
  lightOf,
  placeShare,
  sample,
  useLampPicture,
} from './undertone-palette';
import type { UndertoneLevel, UndertonePlace } from './undertone-props';
import {
  attack,
  breath,
  coreScale,
  coreStrength,
  fade,
  heard,
  release,
  steadyLevel,
  washStrength,
} from './undertone-strength';

// The lamp's three elements, once they are in the page.
interface Layers {
  wash: HTMLDivElement;
  rail: HTMLDivElement;
  core: HTMLDivElement;
}

type Easing = 'linear' | 'ease-in-out';

const smooth: Easing = 'ease-in-out';

const percent = 100;

// What the lamp shows next, and over how long it gets there.
interface Showing {
  on: boolean;
  level: number;
  breathes: boolean;
  milliseconds: number;
  easing: Easing;
}

const strengthOf = (
  showing: Showing,
  of: (level: number, breathes: boolean) => number,
): string => String(showing.on ? of(showing.level, showing.breathes) : 0);

/*
 * Writes the two layers' opacity and transform with a transition, so the compositor eases between writes and no
 * frame runs any script. Nothing else about a layer ever changes after it is first painted.
 */
function show({ wash, core }: Layers, showing: Showing): void {
  const timing = `${String(showing.milliseconds)}ms ${showing.easing}`;
  const transition = `opacity ${timing}, transform ${timing}`;

  wash.style.transition = transition;
  wash.style.opacity = strengthOf(showing, washStrength);
  core.style.transition = transition;
  core.style.opacity = strengthOf(showing, coreStrength);
  core.style.transform = `translateX(-50%) scale(${String(coreScale(showing.level))})`;
}

// Slides the core's rail along the edge. A lamp that was out appears in place; a lit one slides there.
function slide({ rail }: Layers, to: UndertonePlace, slides: boolean): void {
  rail.style.transition = slides
    ? `transform ${String(fade)}ms ${smooth}`
    : 'none';
  rail.style.transform = `translateX(${String(placeShare(to) * percent)}%)`;
}

const still = (level: number, on = true): Showing => ({
  on,
  level,
  breathes: false,
  milliseconds: fade,
  easing: smooth,
});

// Breathes in and out with one write for each half: the compositor does the rest.
function breathe(layers: Layers): () => void {
  let high = false;

  const turn = (): void => {
    high = !high;
    show(layers, {
      on: true,
      level: high ? 1 : 0,
      breathes: true,
      milliseconds: breath / 2,
      easing: smooth,
    });
  };

  turn();

  const timer = setInterval(turn, breath / 2);

  return (): void => clearInterval(timer);
}

// Follows a level read ten times a second: quickly up, slowly down.
function follow(layers: Layers, read: () => number): () => void {
  let last = 0;

  const timer = setInterval(() => {
    const level = heard(read());

    show(layers, {
      on: true,
      level,
      breathes: false,
      milliseconds: level > last ? attack : release,
      easing: 'linear',
    });
    last = level;
  }, sample);

  return (): void => clearInterval(timer);
}

const readOf = (level?: UndertoneLevel): (() => number) | undefined => {
  if (!level) return undefined;

  return typeof level === 'function' ? level : (): number => level.get();
};

interface Lit {
  breathes: boolean;
  level?: UndertoneLevel;
  steady: boolean;
}

// Lights the lamp: held with Reduce Motion, breathing, or following the sound. Returns what stops it.
function lightUp(layers: Layers, lit: Lit): (() => void) | undefined {
  if (lit.steady) {
    show(layers, still(steadyLevel));

    return undefined;
  }

  if (lit.breathes) return breathe(layers);

  const read = readOf(lit.level);

  show(layers, still(read ? heard(read()) : 0));

  return read ? follow(layers, read) : undefined;
}

// The lamp's elements once all three are in the page.
const layersOf = ({ wash, rail, core }: Partial<Layers>): Layers | undefined =>
  wash && rail && core ? { wash, rail, core } : undefined;

const layerStyle = (image: string, box: CSSProperties): CSSProperties => ({
  position: 'absolute',
  backgroundImage: image,
  pointerEvents: 'none',
  opacity: 0,
  willChange: 'opacity, transform',
  ...box,
});

const railStyle: CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  top: 0,
  height: 0,
  pointerEvents: 'none',
};

const half = 0.5;

interface LampLayersProps {
  tone: LampProps['tone'];
  picture: LampPicture;
  // Keeps each element as it enters the page, and lets it go as it leaves.
  attach: (name: keyof Layers) => RefCallback<HTMLDivElement>;
}

function LampLayers({
  tone,
  picture,
  attach,
}: LampLayersProps): React.JSX.Element {
  const { wash, core } = picture.boxes;

  return (
    <>
      <div
        ref={attach('wash')}
        data-testid={`undertone-wash-${tone}`}
        style={layerStyle(picture.wash, {
          left: -wash.outset,
          right: -wash.outset,
          top: wash.below - wash.height * half,
          height: wash.height,
        })}
      />
      <div ref={attach('rail')} style={railStyle}>
        <div
          ref={attach('core')}
          data-testid={`undertone-core-${tone}`}
          style={layerStyle(picture.core, {
            left: 0,
            top: core.below - core.height * half,
            width: core.width,
            height: core.height,
            transform: 'translateX(-50%)',
          })}
        />
      </div>
    </>
  );
}

// One tone's wash and core. Each is painted once; after that only its opacity and transform change, on the compositor.
export function Lamp(props: LampProps): React.JSX.Element | null {
  const picture = useLampPicture(props.tone, props.wide);
  const held = useRef<Partial<Layers>>({});
  const wasLit = useRef(false);
  const steady = useReducedMotionNow();
  const light = lightOf(props);
  const place = light?.place;
  const breathes = light?.breathes === true;
  const drawn = picture !== undefined;

  useEffect(() => {
    const layers = drawn ? layersOf(held.current) : undefined;

    if (!layers) return;

    if (!place) {
      wasLit.current = false;

      return show(layers, still(0, false));
    }

    slide(layers, place, wasLit.current);
    wasLit.current = true;

    return lightUp(layers, { breathes, level: props.level, steady });
  }, [drawn, place, breathes, props.level, steady]);

  return picture ? (
    <LampLayers
      tone={props.tone}
      picture={picture}
      attach={(name) => (node) => {
        held.current[name] = node ?? undefined;
      }}
    />
  ) : null;
}
