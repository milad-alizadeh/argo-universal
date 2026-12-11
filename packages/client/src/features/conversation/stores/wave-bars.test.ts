import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  stillWave,
  waveBars,
  waveStepMs,
} from '../utils/conversation-live-activity-content';
import { runWaveBars, waveMoves } from './wave-bars';

// What a run has shown so far, the level it reads, and how to stop it.
interface Running {
  shown: (readonly number[])[];
  hear: (level: number) => void;
  stop: () => void;
}

function running(level = 0.5): Running {
  const shown: (readonly number[])[] = [];
  let heard = level;

  const stop = runWaveBars(
    () => heard,
    (bars) => {
      shown.push(bars);
    },
  );

  return {
    shown,
    stop,
    hear: (next): void => {
      heard = next;
    },
  };
}

describe('the wave of a call', () => {
  it('moves while a call is open and hears the person', () => {
    expect(waveMoves('conversation-1', false)).toBe(true);
  });

  it('is still while the microphone is muted', () => {
    expect(waveMoves('conversation-1', true)).toBe(false);
  });

  it('is still once the call has ended', () => {
    expect(waveMoves(undefined, false)).toBe(false);
  });
});

describe('running wave bars', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows nothing before its first step', () => {
    const { shown } = running();

    vi.advanceTimersByTime(waveStepMs - 1);

    expect(shown).toEqual([]);
  });

  it("shows the bars for the call's level at every step", () => {
    const { shown } = running(0.5);

    vi.advanceTimersByTime(3 * waveStepMs);

    expect(shown).toEqual([
      waveBars(0.5, 0),
      waveBars(0.5, 1),
      waveBars(0.5, 2),
    ]);
  });

  it('reads the level anew at every step', () => {
    const { shown, hear } = running(0.1);

    vi.advanceTimersByTime(waveStepMs);
    hear(0.9);
    vi.advanceTimersByTime(waveStepMs);

    expect(shown).toEqual([waveBars(0.1, 0), waveBars(0.9, 1)]);
  });

  it('shows nothing while the call is silent', () => {
    const { shown } = running(0);

    vi.advanceTimersByTime(10 * waveStepMs);

    expect(shown).toEqual([]);
  });

  it('rests the bars once when the call falls silent, then shows nothing more', () => {
    const { shown, hear } = running(0.5);

    vi.advanceTimersByTime(waveStepMs);
    hear(0);
    vi.advanceTimersByTime(10 * waveStepMs);

    expect(shown).toEqual([waveBars(0.5, 0), stillWave]);
  });

  it('rests the bars when stopped, and shows nothing after', () => {
    const { shown, stop } = running(0.5);

    vi.advanceTimersByTime(waveStepMs);
    stop();
    vi.advanceTimersByTime(10 * waveStepMs);

    expect(shown).toEqual([waveBars(0.5, 0), stillWave]);
  });
});
