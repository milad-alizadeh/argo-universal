import { describe, expect, test } from 'vitest';
import { composerFade, type ComposerFade } from './composer-fade';

const top = (fade: ComposerFade): number => fade.inset + fade.depth;

// Fades a Conversation's Session or a measured card hand the Feed, some reaching past the Composer's top.
const sessionFades: (ComposerFade | undefined)[] = [
  undefined,
  { inset: 18, depth: 39, gradual: true },
  { inset: 30, depth: 30 },
  { inset: 40, depth: 24 },
];

const composerTops = [48, 96, 140];

// The pill row over the card: none, or a row of 44 or 56.
const pillRows = [0, 44, 56];

const depths = [24, 48];

interface Case {
  composerTop: number;
  depth: number;
  sessionFade: ComposerFade | undefined;
  pills: number;
}

function cases(): Case[] {
  const grid = composerTops.flatMap((composerTop) =>
    depths.map((depth) => ({ composerTop, depth })),
  );

  const fades = sessionFades.flatMap((sessionFade) =>
    pillRows.map((pills) => ({ sessionFade, pills })),
  );

  return grid.flatMap((cell) => fades.map((fade) => ({ ...cell, ...fade })));
}

describe('the Feed fade on a phone', () => {
  test('stays behind the Composer card: it never reaches above its top, with pills or without', () => {
    for (const { composerTop, depth, sessionFade, pills } of cases()) {
      const cardTop = Math.max(composerTop - pills, 0);

      const fade = composerFade({
        phone: true,
        composerTop,
        cardTop,
        depth,
        sessionFade,
      });

      expect(top(fade)).toBeLessThanOrEqual(cardTop);
      expect(fade.inset).toBeGreaterThanOrEqual(0);
      expect(fade.depth).toBeGreaterThanOrEqual(cardTop > 0 ? 1 : 0);
    }
  });

  test('keeps a Conversation fade gradual', () => {
    expect(
      composerFade({
        phone: true,
        composerTop: 48,
        cardTop: 48,
        depth: 24,
        sessionFade: { inset: 18, depth: 39, gradual: true },
      }).gradual,
    ).toBe(true);
  });
});

describe('the Feed fade on a wide window', () => {
  test('keeps the session fade it is given', () => {
    const sessionFade = { inset: 18, depth: 39, gradual: true };

    expect(
      composerFade({
        phone: false,
        composerTop: 48,
        cardTop: 24,
        depth: 24,
        sessionFade,
      }),
    ).toEqual(sessionFade);
  });
});
