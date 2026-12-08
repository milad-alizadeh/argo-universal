import type { ViewStyle } from 'react-native';
import type { BandFrame } from './band-frame';
import { barWidth, stripHeight } from './band-layout';

/*
 * A bar is a fixed box holding a round cap at each end and a middle that stretches between them. Each frame moves the
 * caps and stretches the middle with transforms, and sets the colour and the bar's strength, all props Reanimated
 * writes straight to the native views. A height or a position would commit the shadow tree and lay it out again on
 * every frame the band moves.
 */
export type BarPiece = 'bar' | 'topCap' | 'middle' | 'bottomCap';

// One bar of the band's frame, drawn at a scale.
export interface BarFrame {
  frame: BandFrame;
  index: number;
  scale: number;
}

// A middle stretched to nothing keeps this much scale, so its transform stays invertible.
const smallestStretch = 0.001;

// Where a bar's fixed pieces sit: its box, either cap before it moves, and the middle before it stretches.
export interface BarPieces {
  box: ViewStyle;
  cap: ViewStyle;
  middle: ViewStyle;
}

// Where a bar's fixed pieces sit in its box, at this scale.
export function barPiecesOf(scale: number): BarPieces {
  const width = barWidth * scale;
  const strip = stripHeight * scale;

  return {
    box: { position: 'absolute', top: 0, width, height: strip },
    cap: {
      position: 'absolute',
      top: (strip - width) / 2,
      width,
      height: width,
      borderRadius: width / 2,
    },
    middle: {
      position: 'absolute',
      top: width / 2,
      width,
      height: strip - width,
    },
  };
}

// What one piece of a bar sets this frame: the box its strength, the caps their colour and place, the middle its colour and stretch.
export function barPieceStyleOf(
  piece: BarPiece,
  { frame, index, scale }: BarFrame,
): ViewStyle {
  'worklet';

  if (piece === 'bar') return { opacity: frame.strengths[index] ?? 0 };

  const backgroundColor = frame.fills[index];
  const length = ((frame.heights[index] ?? barWidth) - barWidth) * scale;

  if (piece === 'middle') {
    const longest = (stripHeight - barWidth) * scale;

    return {
      backgroundColor,
      transform: [{ scaleY: Math.max(smallestStretch, length / longest) }],
    };
  }

  const shift = piece === 'topCap' ? -length / 2 : length / 2;

  return { backgroundColor, transform: [{ translateY: shift }] };
}
