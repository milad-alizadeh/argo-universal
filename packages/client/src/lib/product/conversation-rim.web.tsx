import {
  defaultStyle,
  duration,
  LUMPS,
  newFront,
  rimLumps,
  waveFront,
  WaveRenderer,
} from 'distortion-waves';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { createRimDetails } from './conversation-rim-details.web';

const rimStyle = {
  ...defaultStyle('vertical'),
  cornerRadius: 0,
  rimWidth: 12,
  rimUnevenness: 0.9,
  hairlineWidth: 0,
  hairlineOpacity: 0,
};
const frameInterval = 1000 / 30;
const rimResolution = 0.4;

const speechResponse = {
  gain: 6,
  noiseFloor: 0.18,
  attack: 0.038,
  release: 0.27,
  settleBelow: 0.04,
  steps: 50,
  travelSpeed: 3.2,
};

export function ConversationRim({
  level,
  focused,
}: {
  level?: () => number;
  focused: boolean;
}): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<WaveRenderer>(null);
  const readLevel = useRef(level);

  useLayoutEffect(() => {
    readLevel.current = level;
  }, [level]);

  useLayoutEffect(() => {
    const surface = canvas.current;

    if (!surface) return;

    renderer.current = new WaveRenderer(surface, { alpha: true });

    const restore = (): void => {
      renderer.current = new WaveRenderer(surface, { alpha: true });
    };

    function retain(event: Event): void {
      event.preventDefault();
    }

    surface.addEventListener('webglcontextlost', retain);
    surface.addEventListener('webglcontextrestored', restore);

    return () => {
      surface.removeEventListener('webglcontextlost', retain);
      surface.removeEventListener('webglcontextrestored', restore);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const surface = canvas.current;

    if (!surface || !dust.current || !focused) return;

    return animateRim(
      surface,
      dust.current,
      () => renderer.current,
      () => readLevel.current?.() ?? 0,
    );
  }, [focused]);

  return (
    <>
      <canvas
        ref={canvas}
        style={rimCanvas}
        data-conversation-rim=""
        aria-hidden
      />
      <canvas ref={dust} style={rimCanvas} aria-hidden />
    </>
  );
}

const rimCanvas = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
} as const;

function animateRim(
  canvas: HTMLCanvasElement,
  dustCanvas: HTMLCanvasElement,
  renderer: () => WaveRenderer | null,
  level: () => number,
): () => void {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const front = newFront();
  const source = { x: 0, y: 0, w: 0, h: 28 };
  const style = { ...rimStyle };
  let details = createRimDetails(dustCanvas);
  const ripples = new Float32Array(LUMPS * 3);
  let rimLayout: ReturnType<typeof rimLayoutOf> = [];
  let width = 1;
  let height = 1;
  let last = 0;
  let rimTime = 0;
  let envelope = 0;
  let previousStrength = -1;
  let previousRenderer: WaveRenderer | null = null;
  let resized = true;
  let frame = 0;

  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;

    width = Math.max(1, entry.contentRect.width);
    height = Math.max(1, entry.contentRect.height);
    canvas.width = Math.max(1, Math.round(width * rimResolution));
    canvas.height = Math.max(1, Math.round(height * rimResolution));
    details?.resize(width, height);
    rimLayout = rimLayoutOf(width, height);
    source.w = width;
    source.y = height - source.h;
    // Keep the stock post-travel rim and explicitly suppress the passing colour band.
    waveFront(0.48, source, width, height, style, null, front);
    front.glow = 0;
    front.clearRadius = -2 * style.rimSoftness;
    front.hairClearRadius = front.clearRadius;
    resized = true;
  });
  observer.observe(canvas);

  const detailEvents = new AbortController();
  const eventOptions = { signal: detailEvents.signal };

  dustCanvas.addEventListener(
    'webglcontextlost',
    (event): void => event.preventDefault(),
    eventOptions,
  );
  dustCanvas.addEventListener(
    'webglcontextrestored',
    (): void => {
      details = createRimDetails(dustCanvas);
      details?.resize(width, height);
    },
    eventOptions,
  );

  function draw(now: number): void {
    frame = requestAnimationFrame(draw);
    details?.draw(now, envelope);

    const elapsed = now - last;
    const engine = renderer();

    if (elapsed < frameInterval - 1 || !engine?.ok || engine.lost) return;

    last = now;
    const step = Math.min(elapsed, 100) / 1000;
    const volume = motion.matches
      ? 0
      : Math.max(0, level() - speechResponse.noiseFloor);
    const gained = volume * speechResponse.gain;
    const target = gained / (1 + gained);
    const timeConstant =
      target > envelope ? speechResponse.attack : speechResponse.release;

    envelope += (target - envelope) * (1 - Math.exp(-step / timeConstant));
    if (envelope < speechResponse.settleBelow) envelope = 0;
    const strength =
      Math.round(envelope * speechResponse.steps) / speechResponse.steps;

    if (
      !strength &&
      strength === previousStrength &&
      !resized &&
      engine === previousRenderer
    )
      return;

    resized = false;
    previousStrength = strength;
    previousRenderer = engine;
    rimTime += step * strength * speechResponse.travelSpeed;
    front.rim = rimStyle.rimStrength * (0.49 + 0.045 * strength);
    front.time = 0.48 * duration(rimStyle) + 0.035 * strength;
    engine.setSize(width, height);
    const rim = rimLumps(rimTime, width, height, 0, style.rimPulse);
    for (const [index, part] of rimLayout.entries()) {
      writeRipple(
        ripples,
        rim,
        index,
        part.centre,
        part.width,
        rimTime - (part.centre / (width + height)) * Math.PI * 2,
        strength * part.response,
      );
    }

    engine.render(front, style, ripples, null, { round: true });
  }

  frame = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    detailEvents.abort();
    details?.dispose();
  };
}

// The shader walks clockwise from the top centre, with three ripples along the bottom.
function rimLayoutOf(width: number, height: number) {
  const bottomStart = width / 2 + height;
  const leftStart = bottomStart + width;

  return [
    { centre: width * 0.25, width: width * 0.19, response: 0.76 },
    { centre: width / 2 + height / 2, width: height * 0.28, response: 0.57 },
    { centre: bottomStart + width * 0.16, width: width * 0.15, response: 1 },
    { centre: bottomStart + width * 0.5, width: width * 0.16, response: 1 },
    { centre: bottomStart + width * 0.84, width: width * 0.15, response: 1 },
    { centre: leftStart + height / 2, width: height * 0.28, response: 0.57 },
    {
      centre: 2 * (width + height) - width * 0.25,
      width: width * 0.19,
      response: 0.76,
    },
  ];
}

function writeRipple(
  into: Float32Array,
  rim: Float32Array,
  index: number,
  centre: number,
  width: number,
  phase: number,
  strength: number,
): void {
  const offset = index * 3;
  const swell = Math.sin(phase + index * 2.4);

  into[offset] = centre + swell * width * 1.15 * strength;
  into[offset + 1] = Math.max(1, width * (1 + swell * 0.36 * strength));
  into[offset + 2] = 0.9 + strength * (0.65 + 0.42 * (rim[offset + 2] ?? 0));
}
