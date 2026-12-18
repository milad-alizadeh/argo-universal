// Animation lengths in milliseconds.
export const motionDuration = {
  enter: 200,
  exit: 150,
  tooltipEnter: 150,
  enterDelay: 50,
  frame: 280,
};

// Cubic Bézier control points, as CSS `cubic-bezier(x1, y1, x2, y2)` takes them.
export const easingCurve = {
  // Starts fast and settles gently, for panes that open or close.
  decelerate: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 },
  // The ease iOS uses when a transparent header gains its scroll edge.
  standard: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
  // Ease-out cubic, for a level or a list that grows or shrinks to where it was set.
  easeOutCubic: { x1: 0.33, y1: 1, x2: 0.68, y2: 1 },
  /*
   * The VoiceGlow's rise, `(1 - e^-3t) / (1 - e^-3)` (VoiceGlowEngine `shape`), as a Bézier: quick to show and long
   * to settle. Text fading in as it streams on iOS and Android eases on it, so it arrives as the glow behind the
   * Composer rises.
   */
  glow: { x1: 0.19, y1: 0.6, x2: 0.36, y2: 0.9 },
  // Ease-in-out quad: starts and settles gently, for a short move between two resting states.
  easeInOutQuad: { x1: 0.45, y1: 0, x2: 0.55, y2: 1 },
};

export type CubicBezier = (typeof easingCurve)[keyof typeof easingCurve];

interface CssTransition {
  duration: number;
  easing: string;
}

// A motion length and curve as the Web Animations API and CSS take them.
export function cssTransition(
  duration: number,
  { x1, y1, x2, y2 }: CubicBezier,
): CssTransition {
  return { duration, easing: `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})` };
}

export const fullTurnDegrees = 360;

export const quarterTurnDegrees = 90;

/*
 * Every hover, pressed and selected tint fades rather than snaps, so a pointer crossing a list, the rail or a menu
 * doesn't make the tints flicker. Web only: a finger's tint follows the touch, with nothing to cross.
 */
export const tintTransitionClassName =
  'web:transition-colors web:duration-150 web:ease-out';
