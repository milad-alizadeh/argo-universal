import { expect, it } from 'vitest';
import { inPieces, inVoicePieces } from './pieces';

it('keeps a short message whole', () => {
  expect(inPieces('All green')).toEqual(['All green']);
});

it('never cuts a character, even when each is several bytes', () => {
  const pieces = inPieces('é'.repeat(600));

  expect(pieces.length).toBeGreaterThan(1);
  expect(pieces.join('')).toBe('é'.repeat(600));

  for (const piece of pieces)
    expect(Buffer.byteLength(piece)).toBeLessThanOrEqual(500);
});

it('splits a long run with no spaces', () => {
  expect(inPieces('x'.repeat(1_200)).map((piece) => piece.length)).toEqual([
    500, 500, 200,
  ]);
});

it('sends the voice a short message whole', () => {
  expect(inVoicePieces('All green')).toEqual(['All green']);
});

it('sends the voice the start of a long message and says the rest is in the Feed', () => {
  const pieces = inVoicePieces('word '.repeat(2_000));

  expect(pieces).toHaveLength(2);
  expect(pieces.at(-1)).toMatch(/ The rest is in the Feed\.$/u);

  for (const piece of pieces)
    expect(Buffer.byteLength(piece)).toBeLessThanOrEqual(500);
});
