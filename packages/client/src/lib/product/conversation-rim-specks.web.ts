import { millisecondsPerSecond } from '@repo/kit/format-elapsed';

export const dustLimit = 64;

export const rippleCount = 44;

export const instanceCount = dustLimit + rippleCount;

export const speckField = {
  born: 0,
  horizontal: 1,
  rise: 2,
  radius: 3,
  lifetime: 4,
  opacity: 5,
} as const;

export const fields = 6;

export const secondsPerStep = 1 / 60;

export const maxCatchUp = 0.1;

const dustThreshold = 0.16;

const maxSpecksPerSecond = 62;

const dust = {
  minimumLifetime: 1.05,
  lifetimeRange: 1.15,
  riseDivisor: 3,
  minimumRise: 35,
  horizontalInset: 0.025,
  horizontalRange: 0.95,
  minimumRadius: 0.64,
  radiusRange: 0.51,
  baseOpacity: 0.62,
  speechOpacity: 0.42,
  minimumFlicker: 0.78,
  flickerRange: 0.22,
};

// oxlint-disable-next-line sonarjs/pseudo-random -- Decorative specks use non-cryptographic randomness.
const random = (): number => Math.random();

export class Specks {
  public readonly data = new Float32Array(instanceCount * fields);
  private time = 0;
  private accumulator = 0;
  private lastFrame = 0;
  private carry = 0;
  private cursor = 0;
  private dirty = true;
  private newestDeath = 0;

  public advance(now: number, strength: number, height: number): boolean {
    if (!this.lastFrame) this.lastFrame = now;

    this.accumulator += Math.min(
      maxCatchUp,
      (now - this.lastFrame) / millisecondsPerSecond,
    );
    this.lastFrame = now;

    const raised = Math.max(
      0,
      (strength - dustThreshold) / (1 - dustThreshold),
    );

    const rate = maxSpecksPerSecond * raised * raised;

    this.step({ rate, height, strength });

    const changed = this.dirty;

    this.dirty = false;

    return changed;
  }

  public get elapsed(): number {
    return this.time;
  }

  public get fraction(): number {
    return this.accumulator / secondsPerStep;
  }

  public get visible(): boolean {
    return this.time < this.newestDeath;
  }

  private step({
    rate,
    height,
    strength,
  }: {
    rate: number;
    height: number;
    strength: number;
  }): void {
    while (this.accumulator >= secondsPerStep) {
      this.time += secondsPerStep;
      this.accumulator -= secondsPerStep;
      this.carry += rate * secondsPerStep;

      if (this.carry >= 1) {
        this.carry--;
        this.spawn(height, strength);
      }
    }
  }

  private spawn(height: number, strength: number): void {
    const offset = this.cursor * fields;

    this.cursor = (this.cursor + 1) % dustLimit;

    if (
      this.time <
      (this.data[offset + speckField.born] ?? 0) +
        (this.data[offset + speckField.lifetime] ?? 0)
    )
      return;

    const lifetime = dust.minimumLifetime + dust.lifetimeRange * random();

    this.writeSpeck(offset, { height, strength, lifetime });
    this.newestDeath = Math.max(this.newestDeath, this.time + lifetime);
    this.dirty = true;
  }

  private writeSpeck(
    offset: number,
    {
      height,
      strength,
      lifetime,
    }: { height: number; strength: number; lifetime: number },
  ): void {
    const range = random();
    const maxRise = Math.max(0, height / dust.riseDivisor - dust.minimumRise);

    this.data[offset + speckField.born] = this.time;
    this.data[offset + speckField.horizontal] =
      dust.horizontalInset + dust.horizontalRange * random();
    this.data[offset + speckField.rise] =
      dust.minimumRise + maxRise * range * range;
    this.data[offset + speckField.radius] =
      dust.minimumRadius + dust.radiusRange * random();
    this.data[offset + speckField.lifetime] = lifetime;
    this.data[offset + speckField.opacity] =
      Math.min(1, dust.baseOpacity + strength * dust.speechOpacity) *
      (dust.minimumFlicker + dust.flickerRange * random());
  }
}
