import type { ArrivingRunProps } from './arriving-run-props';

/*
 * Arriving text shows at once on iOS and Android, as it does under reduced motion. A fade here had to set React state
 * on every frame for every run, since a run is text inside a paragraph and not a view: each step rendered the block,
 * committed it and laid the paragraph out again, and stepped only as fast as a busy JS thread let it
 * (docs/research/phone-performance.md). The web fades in CSS (arriving-run.web.tsx).
 */
export function ArrivingRun({ children }: ArrivingRunProps): string {
  return children;
}
