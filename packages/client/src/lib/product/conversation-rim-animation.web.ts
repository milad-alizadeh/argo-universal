import { millisecondsPerSecond } from '@repo/kit/format-elapsed';
import { easingCurve } from '@repo/kit/motion';
import {
  bezierEase,
  defaultStyle,
  duration,
  LUMPS,
  newFront,
  type RGB,
  rimLumps,
  waveFront,
  type WaveRenderer,
} from 'distortion-waves';
import { createRimDetails } from './conversation-rim-details.web';
import { mutedRimPalette, turnMute } from './conversation-rim-palette';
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

// How much stronger the rim draws while muted, so its deep red stays deep over a light window instead of thinning to rose.
const mutedBoost = 0.8;

// The design system's standard curve, so the turn starts gently and settles gently whichever way it runs.
const easeMute = bezierEase(
  easingCurve.standard.x1,
  easingCurve.standard.y1,
  easingCurve.standard.x2,
  easingCurve.standard.y2,
);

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
  // The theme's danger colour while the microphone is muted; nothing while it is live.
  muted: () => RGB | null;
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
  private muteProgress = 0;
  private muteShare = 0;
  private mutedColour: RGB = [0, 0, 0];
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
    this.details?.tint(this.mutedColour, this.muteShare);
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

    // The mute turns every frame, so it is stepped here and never skipped by the check below.
    if (this.unchanged(strength, engine, this.turnMute(step))) return;

    this.render(engine, strength, step);
  };

  // Nothing to draw: no voice, no size, colour or renderer change since the last frame.
  private unchanged(
    strength: number,
    engine: WaveRenderer,
    turning: boolean,
  ): boolean {
    return (
      !strength &&
      strength === this.previousStrength &&
      !this.resized &&
      !turning &&
      engine === this.previousRenderer
    );
  }

  // Eases every part of the rim (palette, ripples, specks and strength) toward red while muted and back to its live colours after; true while it is still turning.
  private turnMute(step: number): boolean {
    const colour = this.options.muted();
    const target = colour ? 1 : 0;
    const recoloured = colour !== null && colour !== this.mutedColour;
    const previous = this.muteShare;

    if (colour) this.mutedColour = colour;

    this.muteProgress = turnMute(this.muteProgress, {
      target,
      seconds: step,
      reducedMotion: this.motion.matches,
    });
    this.muteShare = easeMute(this.muteProgress);

    if (this.muteShare === previous && !recoloured) return false;

    this.paintMute();

    return true;
  }

  private paintMute(): void {
    this.style.palette = mutedRimPalette(
      rimStyle.palette,
      this.mutedColour,
      this.muteShare,
    );
    this.details?.tint(this.mutedColour, this.muteShare);
  }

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
      (rimTiming.quietStrength + rimTiming.speechStrength * strength) *
      (1 + mutedBoost * this.muteShare);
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
