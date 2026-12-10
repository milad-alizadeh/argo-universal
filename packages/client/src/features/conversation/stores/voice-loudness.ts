/*
 * Every Conversation sound aims for -16 LUFS (ITU-R BS.1770 / Apple mobile speech standard, true peak <= -1.5 dBTP).
 * OpenAI GPT-Live and Grok voice streams sit around -22 to -24 LUFS (-20.7 dBFS loudest 400 ms RMS), so a +6 dB (2x)
 * makeup gain at volume 100 brings spoken output to the same -16 LUFS target as the normalized earcons.
 */
export const voicePlaybackGain = 2;

/*
 * Peak amplitude for the synthesized two-note Settings speaker test chime (880 Hz + 1320 Hz).
 * At 1.0 the chime measures -11.05 LUFS; scaling by 0.565 (-4.96 dB) lands it at -16.0 LUFS to match earcons and voice.
 */
export const chimePeakAmplitude = 0.565;

const limiterThresholdDb = -3;

const limiterKneeDb = 6;

const limiterRatio = 12;

const limiterAttackSeconds = 0.002;

const limiterReleaseSeconds = 0.05;

export interface LimiterNode<Destination = AudioNode> {
  threshold: { value: number };
  knee: { value: number };
  ratio: { value: number };
  attack: { value: number };
  release: { value: number };
  connect: (destination: Destination) => void;
  disconnect: () => void;
}

export interface LimiterContext<
  Destination = AudioNode,
  Limiter extends LimiterNode<Destination> = LimiterNode<Destination>,
> {
  createDynamicsCompressor?: () => Limiter;
}

export interface ConnectableSource<Target> {
  connect: (destination: Target) => void;
}

/*
 * Gentle safety limiter after makeup gain so +6 dB voice boost never clips loud peaks in Web Audio.
 * Returns null in minimal environments whose AudioContext omits `createDynamicsCompressor`.
 */
export function createVoiceLimiter<
  Destination = AudioNode,
  Limiter extends LimiterNode<Destination> = LimiterNode<Destination>,
>(context: LimiterContext<Destination, Limiter>): Limiter | null {
  if (typeof context.createDynamicsCompressor !== 'function') return null;

  const limiter = context.createDynamicsCompressor();

  limiter.threshold.value = limiterThresholdDb;
  limiter.knee.value = limiterKneeDb;
  limiter.ratio.value = limiterRatio;
  limiter.attack.value = limiterAttackSeconds;
  limiter.release.value = limiterReleaseSeconds;

  return limiter;
}

export function connectWithLimiter<
  Destination = AudioNode,
  Limiter extends LimiterNode<NoInfer<Destination>> = LimiterNode<
    NoInfer<Destination>
  >,
>(
  source: ConnectableSource<NoInfer<Destination>> &
    ConnectableSource<NoInfer<Limiter>>,
  destination: Destination,
  context: LimiterContext<NoInfer<Destination>, Limiter>,
): Limiter | null {
  const limiter = createVoiceLimiter(context);

  if (limiter) {
    source.connect(limiter);
    limiter.connect(destination);

    return limiter;
  }

  source.connect(destination);

  return null;
}
