import type { FieldLinkRing } from './field-link-props';

const fullPercent = 100;

// The ring's filled share, 0 to 1, whatever percent it was given.
export const ringShare = (ring: FieldLinkRing): number =>
  Math.min(fullPercent, Math.max(0, ring.percent)) / fullPercent;

// A danger ring reads its value in red too; any other value stays muted.
export const ringValueTone = (
  ring: FieldLinkRing | undefined,
): 'danger' | 'muted' => (ring?.tone === 'danger' ? 'danger' : 'muted');

// The ring's ink: the foreground, or red near the end.
export const ringColor = (
  ring: FieldLinkRing,
  colors: { foreground?: string; danger?: string },
): string | undefined =>
  ring.tone === 'danger' ? colors.danger : colors.foreground;
