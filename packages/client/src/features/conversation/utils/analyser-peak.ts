const loudest = 255;

// How loud a stream is: the strength of its loudest frequency.
export function peakOf(bins: Iterable<number>): number {
  let peak = 0;

  for (const bin of bins) peak = Math.max(peak, bin);

  return peak / loudest;
}
