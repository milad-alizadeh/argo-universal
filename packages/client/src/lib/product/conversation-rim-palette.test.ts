import { defaultStyle, type RGB } from 'distortion-waves';
import { describe, expect, it } from 'vitest';
import {
  mutedRimPalette,
  muteTurnSeconds,
  turnMute,
} from './conversation-rim-palette';

const live = defaultStyle('vertical').palette;

const red: RGB = [160, 20, 20];

const allColours = (palette: typeof live): RGB[] => [
  ...palette.colors,
  palette.ahead,
  palette.behind,
];

const between = (value: number, ends: number[]): boolean =>
  value >= Math.min(...ends) && value <= Math.max(...ends);

describe('mutedRimPalette', () => {
  it('keeps the live palette itself while the microphone is live', () => {
    expect(mutedRimPalette(live, red, 0)).toBe(live);
  });

  it('draws every colour as the red or deeper once fully muted', () => {
    const muted = mutedRimPalette(live, red, 1);

    expect(muted.colors).toHaveLength(live.colors.length);

    for (const [r, g, b] of allColours(muted)) {
      expect(r).toBeLessThanOrEqual(red[0]);
      expect(g / r).toBeCloseTo(red[1] / red[0]);
      expect(b / r).toBeCloseTo(red[2] / red[0]);
    }
  });

  it('lies between the two while turning', () => {
    const [first] = live.colors;
    const [half] = mutedRimPalette(live, red, 0.5).colors;
    const [full] = mutedRimPalette(live, red, 1).colors;

    if (!first || !half || !full)
      throw new Error('The palette needs a colour.');

    const inRange = half.every((channel, index) =>
      between(channel, [first[index] ?? 0, full[index] ?? 0]),
    );

    expect(inRange).toBe(true);
  });
});

describe('turnMute', () => {
  const frame = 1 / 30;
  const motion = { seconds: frame, reducedMotion: false };

  it('turns over many frames rather than at once', () => {
    let progress = 0;
    let frames = 0;

    while (progress < 1) {
      progress = turnMute(progress, { ...motion, target: 1 });
      frames += 1;
    }

    expect(frames).toBeGreaterThanOrEqual(Math.floor(muteTurnSeconds / frame));
  });

  it('turns back from where it is when unmuted halfway', () => {
    const halfway = turnMute(0, { ...motion, seconds: 0.25, target: 1 });
    const back = turnMute(halfway, { ...motion, target: 0 });

    expect(back).toBeLessThan(halfway);
    expect(halfway - back).toBeCloseTo(frame / muteTurnSeconds);
  });

  it('turns at once under reduced motion', () => {
    expect(turnMute(0, { ...motion, reducedMotion: true, target: 1 })).toBe(1);
    expect(turnMute(1, { ...motion, reducedMotion: true, target: 0 })).toBe(0);
  });
});
