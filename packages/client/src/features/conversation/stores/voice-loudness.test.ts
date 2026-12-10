import { describe, expect, it } from 'vitest';
import {
  chimePeakAmplitude,
  createVoiceLimiter,
  type LimiterContext,
  type LimiterNode,
  voicePlaybackGain,
} from './voice-loudness';

describe('voice loudness calibration', () => {
  it('applies +6 dB makeup gain to bring -22 LUFS voice streams to the -16 LUFS target', () => {
    const boostDb = 20 * Math.log10(voicePlaybackGain);

    expect(boostDb).toBeCloseTo(6.02, 1);
  });

  it('scales the Settings speaker test chime to the -16 LUFS target', () => {
    const chimeDb = -11.05 + 20 * Math.log10(chimePeakAmplitude);

    expect(chimeDb).toBeCloseTo(-16.0, 1);
  });

  it('returns null when an AudioContext has no dynamics compressor', () => {
    const minimal: LimiterContext = {};

    expect(createVoiceLimiter(minimal)).toBeNull();
  });

  it('configures a soft safety limiter when createDynamicsCompressor is available', () => {
    const node: LimiterNode = {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      connect: (destination) => destination,
      disconnect: () => {},
    };

    const context: LimiterContext = {
      createDynamicsCompressor: () => node,
    };

    const limiter = createVoiceLimiter(context);

    expect(limiter).toBe(node);
    expect(node.threshold.value).toBe(-3);
    expect(node.ratio.value).toBe(12);
  });
});
