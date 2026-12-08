import type { ViewStyle } from 'react-native';
import { describe, expect, it } from 'vitest';
import { type BarPiece, barPiecesOf, barPieceStyleOf } from './band-bar-style';
import { cssRgbOf } from './band-colour';
import type { BandFrame } from './band-frame';
import { barReach, barWidth, stripHeight } from './band-layout';

// The props Reanimated writes straight to a native view; any other prop commits the shadow tree and lays it out again.
const propsWithoutLayout = new Set(['transform', 'opacity', 'backgroundColor']);

const frameOf = (height: number): BandFrame => ({
  heights: [height],
  fills: [cssRgbOf([10, 20, 30])],
  strengths: [0.5],
});

const pieces: BarPiece[] = ['bar', 'topCap', 'middle', 'bottomCap'];

describe('a waveform bar each frame', () => {
  it.each([barWidth, 17, barReach])(
    'sets only props that need no layout, at height %d',
    (height) => {
      const styles = pieces.map((piece) =>
        barPieceStyleOf(piece, {
          frame: frameOf(height),
          index: 0,
          scale: 0.5,
        }),
      );

      const props = styles.flatMap((style) => Object.keys(style));

      expect(props.filter((prop) => !propsWithoutLayout.has(prop))).toEqual([]);
    },
  );
});

const centre = (scale: number): number => {
  const { cap } = barPiecesOf(scale);

  return Number(cap.top) + (barWidth * scale) / 2;
};

const translateOf = (style: ViewStyle): number => {
  const [move] = Array.isArray(style.transform) ? style.transform : [];

  return move !== undefined && 'translateY' in move
    ? Number(move.translateY)
    : 0;
};

describe('a waveform bar drawn from its pieces', () => {
  it.each([barWidth, 17, barReach])(
    'is as tall as its height and centred in the strip, at height %d',
    (height) => {
      const scale = 0.5;

      const styleOf = (piece: BarPiece): ViewStyle =>
        barPieceStyleOf(piece, { frame: frameOf(height), index: 0, scale });

      const radius = (barWidth * scale) / 2;
      const top = centre(scale) + translateOf(styleOf('topCap')) - radius;
      const bottom = centre(scale) + translateOf(styleOf('bottomCap')) + radius;

      expect(bottom - top).toBeCloseTo(height * scale);
      expect((top + bottom) / 2).toBeCloseTo((stripHeight * scale) / 2);
    },
  );

  it("shows its strength as the whole bar's opacity", () => {
    expect(
      barPieceStyleOf('bar', { frame: frameOf(barWidth), index: 0, scale: 1 }),
    ).toEqual({
      opacity: 0.5,
    });
  });
});
