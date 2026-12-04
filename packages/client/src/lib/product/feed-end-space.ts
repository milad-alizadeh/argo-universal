interface FeedEndSpaceOptions {
  cover: number;
  gap: number;
  gradualFadeEnd?: number;
  hasPhoneTray: boolean;
}

export function feedEndSpace({
  cover,
  gap,
  gradualFadeEnd,
  hasPhoneTray,
}: FeedEndSpaceOptions): number {
  const composerEnd = cover + gap;
  const fadeEnd = gradualFadeEnd ?? composerEnd;

  return hasPhoneTray ? Math.max(composerEnd, fadeEnd) : fadeEnd;
}
