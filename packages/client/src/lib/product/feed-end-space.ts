interface FeedEndSpaceOptions {
  cover: number;
  gap: number;
  gradualFadeEnd?: number;
}

// The Feed's last row rests at least one gap above what covers its end, and below a gradual fade's end.
export function feedEndSpace({
  cover,
  gap,
  gradualFadeEnd = 0,
}: FeedEndSpaceOptions): number {
  return Math.max(cover + gap, gradualFadeEnd);
}
