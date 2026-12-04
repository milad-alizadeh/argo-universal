import type { ReactNode } from 'react';

// System Liquid Glass where available; one shared fallback elsewhere (ADR-0023).
export interface LiquidGlassProps {
  // A radius role: a container (a Surface or card), a sheet, or a pill (fully rounded, as a chip).
  corners: 'container' | 'sheet' | 'top-sheet' | 'pill';
  // Overrides the shared fallback on platforms without system Liquid Glass.
  fallbackClassName?: string;
  // Layout only (width, alignment, stacking), kept by both drawings.
  className?: string;
  // False draws the fallback surface even where glass is available.
  glass?: boolean;
  // Whether the glass answers touches, as a pressable chip does.
  interactive?: boolean;
  // Use the clearer system Liquid Glass style over a visible background.
  clear?: boolean;
  // The dark neutral tint for a prominent control with a light foreground.
  darkTint?: boolean;
  // Inherits a parent material on native and fallback paths without another effect.
  inherit?: boolean;
  children: ReactNode;
}
