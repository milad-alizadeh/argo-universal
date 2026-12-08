import { describe, expect, it } from 'vitest';
import { shimmerBand, shimmerOffset } from './shimmer-band';

describe('native shimmer geometry', () => {
  it.each([2, 3])(
    'keeps translated clip edges on the %dx pixel grid',
    (scale) => {
      const band = shimmerBand(1.17, scale);

      const geometry = {
        width: 317 / scale,
        bandWidth: band.width,
        pixelScale: scale,
      };

      for (const direction of [1, -1] as const) {
        for (const progress of [0, 0.123, 0.5, 0.997, 1]) {
          const offset = shimmerOffset(progress, geometry, direction);

          for (const { start, width: sliceWidth } of band.slices) {
            const leadingEdge = (offset + direction * start) * scale;
            const trailingEdge = leadingEdge + direction * sliceWidth * scale;
            expect(leadingEdge).toBeCloseTo(Math.round(leadingEdge), 8);
            expect(trailingEdge).toBeCloseTo(Math.round(trailingEdge), 8);
          }
        }
      }
    },
  );
});
