/*
 * The browser's `--shimmer-band` of 8em at the phone's 17-point Body text, before the reader's text size
 * scales it. Across it the line's colour rises from its resting strength at both edges to whole at the middle,
 * as the browser's gradient does.
 */
const bodyBandWidth = 136;

/*
 * React Native cannot clip text to a gradient without a masking view, so the band is cut into slices, each
 * showing the line at the gradient's strength across it. Sixteen keep each step near a tenth of the colour,
 * too fine to see on moving glyphs, where one hard-edged slice read as a box sliding over the line.
 */
const sliceCount = 16;

export interface BandSlice {
  start: number;
  opacity: number;
}

export interface Band {
  width: number;
  sliceWidth: number;
  slices: BandSlice[];
}

// The gradient's height at a slice's middle: 0 at the band's edges, 1 at its centre.
function sliceOpacity(index: number): number {
  const centre = (index * 2 + 1) / sliceCount;

  return 1 - Math.abs(centre - 1);
}

// The band for the reader's text size, so it stays 8em wide as the browser's does.
export function shimmerBand(fontScale: number): Band {
  const width = bodyBandWidth * fontScale;
  const sliceWidth = width / sliceCount;

  return {
    width,
    sliceWidth,
    slices: Array.from({ length: sliceCount }, (_, index) => ({
      start: index * sliceWidth,
      opacity: sliceOpacity(index),
    })),
  };
}
