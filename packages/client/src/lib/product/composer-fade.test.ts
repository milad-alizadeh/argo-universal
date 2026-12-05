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

const depths = [24, 48];

describe('the Feed fade on a phone', () => {
  test('stays behind the Composer: it never reaches above its top', () => {
    for (const composerTop of composerTops)
      for (const depth of depths)
        for (const sessionFade of sessionFades) {
          const fade = composerFade({
            phone: true,
            composerTop,
            depth,
            sessionFade,
          });

          expect(top(fade)).toBeLessThanOrEqual(composerTop);
          expect(fade.inset).toBeGreaterThanOrEqual(0);
          expect(fade.depth).toBeGreaterThan(0);
        }
  });

  test('keeps a Conversation fade gradual', () => {
    expect(
      composerFade({
        phone: true,
        composerTop: 48,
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
      composerFade({ phone: false, composerTop: 48, depth: 24, sessionFade }),
    ).toEqual(sessionFade);
  });
});
