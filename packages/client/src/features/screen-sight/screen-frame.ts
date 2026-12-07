// The long side of a shared frame, as for every mobile capture: small enough for an Agent, and under the size limit.
export const frameLongSide = 1_280;

// A frame's size scaled down to fit the long side, never up.
export function frameSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const scale = Math.min(1, frameLongSide / Math.max(width, height));

  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}
