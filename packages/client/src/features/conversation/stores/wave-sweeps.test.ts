import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  waveSweepMs,
  type WaveSweep,
} from '../utils/conversation-live-activity-content';
import { runWaveSweeps, waveMoves } from './wave-sweeps';

// The sweeps a run has shown so far, and how to stop it.
interface Running {
  shown: (WaveSweep | undefined)[];
  stop: () => void;
}

function running(): Running {
  const shown: (WaveSweep | undefined)[] = [];

  const stop = runWaveSweeps((sweep) => {
    shown.push(sweep);
  });

  return { shown, stop };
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

describe('running wave sweeps', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a sweep at once, lasting one sweep from now', () => {
    const { shown } = running();

    vi.advanceTimersByTime(0);

    expect(shown).toEqual([
      { from: 10_000, to: 10_000 + waveSweepMs, reversed: false },
    ]);
  });

  it('shows the next sweep as each one ends, every two seconds', () => {
    const { shown } = running();

    vi.advanceTimersByTime(3 * waveSweepMs);

    expect(waveSweepMs).toBe(2000);
    expect(shown.map((sweep) => sweep?.from)).toEqual([
      10_000, 12_000, 14_000, 16_000,
    ]);
  });

  it('reverses the bars with every sweep', () => {
    const { shown } = running();

    vi.advanceTimersByTime(3 * waveSweepMs);

    expect(shown.map((sweep) => sweep?.reversed)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it('shows no sweep once stopped, and no more after', () => {
    const { shown, stop } = running();

    vi.advanceTimersByTime(waveSweepMs);
    stop();
    vi.advanceTimersByTime(5 * waveSweepMs);

    expect(shown).toHaveLength(3);
    expect(shown.at(-1)).toBeUndefined();
  });

  it('shows nothing when stopped before its first sweep', () => {
    const { shown, stop } = running();

    stop();
    vi.advanceTimersByTime(waveSweepMs);

    expect(shown).toEqual([undefined]);
  });

  it('starts over from a rising first sweep when run again', () => {
    running().stop();
    const { shown } = running();

    vi.advanceTimersByTime(0);

    expect(shown[0]?.reversed).toBe(false);
  });
});
