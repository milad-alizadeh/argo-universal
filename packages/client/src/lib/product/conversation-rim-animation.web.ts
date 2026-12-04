import { millisecondsPerSecond } from '@repo/kit/format-elapsed';
import {
  defaultStyle,
  duration,
  LUMPS,
  newFront,
  rimLumps,
  waveFront,
  type WaveRenderer,
} from 'distortion-waves';
import { createRimDetails } from './conversation-rim-details.web';
import {
  rimLayoutOf,
  rippleFields,
  writeRipples,
} from './conversation-rim-ripples.web';

const rimStyle = {
  ...defaultStyle('vertical'),
  cornerRadius: 0,
  rimWidth: 12,
  rimUnevenness: 0.9,
  hairlineWidth: 0,
  hairlineOpacity: 0,
};

const rimTiming = {
  framesPerSecond: 30,
  maxFrameMilliseconds: 100,
  settledFront: 0.48,
  strengthAdvance: 0.035,
  quietStrength: 0.49,
  speechStrength: 0.045,
};

const frameInterval = millisecondsPerSecond / rimTiming.framesPerSecond;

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

interface RimOptions {
  canvas: HTMLCanvasElement;
  dustCanvas: HTMLCanvasElement;
  renderer: () => WaveRenderer | null;
  level: () => number;
}

class RimAnimation {
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly front = newFront();
  private readonly source = { x: 0, y: 0, w: 0, h: 28 };
  private readonly style = { ...rimStyle };
  private readonly ripples = new Float32Array(LUMPS * rippleFields);
  private readonly detailEvents = new AbortController();
  private readonly observer = new ResizeObserver(([entry]) => {
    if (entry) this.resize(entry.contentRect);
  });
  private details;
  private rimLayout: ReturnType<typeof rimLayoutOf> = [];
  private width = 1;
  private height = 1;
  private last = 0;
  private rimTime = 0;
  private envelope = 0;
  private previousStrength = -1;
  private previousRenderer: WaveRenderer | null = null;
  private resized = true;
  private frame: number;

  public constructor(private readonly options: RimOptions) {
    const { canvas, dustCanvas } = options;
    const eventOptions = { signal: this.detailEvents.signal };

    this.details = createRimDetails(dustCanvas);
    this.observer.observe(canvas);
    dustCanvas.addEventListener(
      'webglcontextlost',
      (event): void => event.preventDefault(),
      eventOptions,
    );
    dustCanvas.addEventListener(
      'webglcontextrestored',
      this.restoreDetails,
      eventOptions,
    );
    this.frame = requestAnimationFrame(this.draw);
  }

  private readonly restoreDetails = (): void => {
    this.details = createRimDetails(this.options.dustCanvas);
    this.details?.resize(this.width, this.height);
  };

  private resize(rect: DOMRectReadOnly): void {
    const { canvas } = this.options;
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);

    Object.assign(this, { width, height, resized: true });
    canvas.width = Math.max(1, Math.round(width * rimResolution));
    canvas.height = Math.max(1, Math.round(height * rimResolution));
    this.details?.resize(width, height);
    this.rimLayout = rimLayoutOf(width, height);
    this.resetFront();
  }

  private resetFront(): void {
    const { source, style, front, width, height } = this;

    source.w = width;
    source.y = height - source.h;
    // Keep the stock post-travel rim and suppress the passing colour band.
    waveFront(
      rimTiming.settledFront,
      source,
      width,
      height,
      style,
      null,
      front,
    );
    front.glow = 0;
    front.clearRadius = -2 * style.rimSoftness;
    front.hairClearRadius = front.clearRadius;
  }

  private strengthFor(step: number): number {
    const volume = this.motion.matches
      ? 0
      : Math.max(0, this.options.level() - speechResponse.noiseFloor);

    const gained = volume * speechResponse.gain;
    const target = gained / (1 + gained);

    const timeConstant =
      target > this.envelope ? speechResponse.attack : speechResponse.release;

    this.envelope +=
      (target - this.envelope) * (1 - Math.exp(-step / timeConstant));

    if (this.envelope < speechResponse.settleBelow) this.envelope = 0;

    return (
      Math.round(this.envelope * speechResponse.steps) / speechResponse.steps
    );
  }

  private readonly draw = (now: number): void => {
    this.frame = requestAnimationFrame(this.draw);
    this.details?.draw(now, this.envelope);

    const elapsed = now - this.last;
    const engine = this.options.renderer();

    if (elapsed < frameInterval - 1 || !engine?.ok || engine.lost) return;

    this.last = now;

    const step =
      Math.min(elapsed, rimTiming.maxFrameMilliseconds) / millisecondsPerSecond;

    const strength = this.strengthFor(step);

    if (
      !strength &&
      strength === this.previousStrength &&
      !this.resized &&
      engine === this.previousRenderer
    )
      return;

    this.render(engine, strength, step);
  };

  private render(engine: WaveRenderer, strength: number, step: number): void {
    const { width, height, front, style, ripples, rimLayout } = this;

    this.resized = false;
    this.previousStrength = strength;
    this.previousRenderer = engine;
    this.rimTime += step * strength * speechResponse.travelSpeed;
    this.setFrontStrength(strength);
    engine.setSize(width, height);
    const rim = rimLumps(this.rimTime, width, height, 0, style.rimPulse);

    writeRipples(ripples, rim, {
      layout: rimLayout,
      rimTime: this.rimTime,
      span: width + height,
      strength,
    });
    engine.render(front, style, ripples, null, { round: true });
  }

  private setFrontStrength(strength: number): void {
    const { front } = this;

    front.rim =
      rimStyle.rimStrength *
      (rimTiming.quietStrength + rimTiming.speechStrength * strength);
    front.time =
      rimTiming.settledFront * duration(rimStyle) +
      rimTiming.strengthAdvance * strength;
  }

  public dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.detailEvents.abort();
    this.details?.dispose();
  }
}

export function animateRim(options: RimOptions): () => void {
  const animation = new RimAnimation(options);

  return (): void => animation.dispose();
}
