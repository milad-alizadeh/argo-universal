import { describe, expect, it } from 'vitest';
import {
  drainMilliseconds,
  floorCharactersPerSecond,
  type Pace,
  paced,
} from './paced-text';

const tick = 50;

const words = (count: number): string =>
  Array.from({ length: count }, (_, index) => `word${index}`).join(' ');

// Ticks until the whole text shows, or the limit.
function ticksToShow(text: string, from: Pace, limit = 10_000): number {
  let pace = from;
  let ticks = 0;

  while (pace.shown < text.length && ticks < limit) {
    pace = paced(text, pace, { elapsed: tick });
    ticks += 1;
  }

  return ticks;
}

describe('paced', () => {
  it('releases a large backlog within a few seconds, fastest while it is largest', () => {
    const text = words(500);
    const first = paced(text, { shown: 0, carry: 0 }, { elapsed: tick });

    expect(first.shown).toBeGreaterThan(
      text.length * (tick / drainMilliseconds) * 0.8,
    );
    expect(ticksToShow(text, { shown: 0, carry: 0 }) * tick).toBeLessThan(3000);
  });

  it('keeps the reveal within the drain time of a steady stream', () => {
    const charactersPerTick = 30;
    const text = words(2000);
    let pace: Pace = { shown: 0, carry: 0 };
    let worst = 0;

    for (
      let arrived = charactersPerTick;
      arrived < text.length;
      arrived += charactersPerTick
    ) {
      pace = paced(text.slice(0, arrived), pace, { elapsed: tick });
      worst = Math.max(worst, arrived - pace.shown);
    }

    const perMillisecond = charactersPerTick / tick;

    expect(worst / perMillisecond).toBeLessThanOrEqual(
      drainMilliseconds + tick * 2,
    );
  });

  it('never releases slower than the floor rate', () => {
    const text = 'a few words to show';
    const pace = paced(text, { shown: 0, carry: 0 }, { elapsed: 1000 });

    expect(pace.shown).toBe(Math.min(text.length, floorCharactersPerSecond));
  });

  it('cuts after the last space it reaches, so a word shows whole', () => {
    // At the floor rate 54 ms releases eight characters, which end inside "beta".
    expect(
      paced('alpha beta gamma', { shown: 0, carry: 0 }, { elapsed: 54 }),
    ).toEqual({
      shown: 'alpha '.length,
      carry: 0,
    });
  });

  it('releases a word longer than a tick whole', () => {
    const word = 'x'.repeat(400);

    expect(
      paced(`${word} next`, { shown: 0, carry: 0 }, { elapsed: tick }).shown,
    ).toBe(word.length + 1);
  });

  it('shows a plain last word that may still be growing', () => {
    expect(
      paced('alpha bet', { shown: 0, carry: 0 }, { elapsed: 1000, open: true })
        .shown,
    ).toBe('alpha bet'.length);
  });

  it('holds a last word with Markdown in it until a space follows it or the stream ends', () => {
    const text = 'alpha **bri';

    expect(
      paced(text, { shown: 0, carry: 0 }, { elapsed: 1000, open: true }).shown,
    ).toBe('alpha '.length);
    expect(
      paced(text, { shown: 6, carry: 0 }, { elapsed: 1000, open: true }).shown,
    ).toBe(6);
    expect(
      paced(text, { shown: 6, carry: 0 }, { elapsed: 1000, open: false }).shown,
    ).toBe(text.length);
  });

  it('leaves a line that starts with syntax, as a closing fence, to the streaming lexer', () => {
    const text = '```ts\nconst a = 1;\n```';

    expect(
      paced(text, { shown: 0, carry: 0 }, { elapsed: 1000, open: true }).shown,
    ).toBe(text.length);
  });

  it('never splits a surrogate pair', () => {
    const text = '😀'.repeat(300);
    let pace: Pace = { shown: 0, carry: 0 };

    while (pace.shown < text.length) {
      pace = paced(text, pace, { elapsed: 7 });
      const code = text.charCodeAt(pace.shown - 1);

      expect(code >= 0xd8_00 && code <= 0xdb_ff).toBe(false);
    }
  });

  it('loses no characters to rounding over many short ticks', () => {
    const text = 'y'.repeat(floorCharactersPerSecond);
    let pace: Pace = { shown: 0, carry: 0 };

    for (let elapsed = 0; elapsed < 2000; elapsed += 1)
      pace = paced(text, pace, { elapsed: 1 });

    expect(pace.shown).toBe(text.length);
  });

  it('shows text that shrank at once', () => {
    expect(
      paced('short', { shown: 40, carry: 0.5 }, { elapsed: tick }),
    ).toEqual({
      shown: 5,
      carry: 0,
    });
  });
});
