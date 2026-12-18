import type { StatusDotProps } from './status-dot-props';

export const neutralStatusDot = { tone: 'neutral' } satisfies StatusDotProps;

export const mutedStatusDot = { tone: 'muted' } satisfies StatusDotProps;

export const accentStatusDot = { tone: 'accent' } satisfies StatusDotProps;

export const infoStatusDot = { tone: 'info' } satisfies StatusDotProps;

export const successStatusDot = { tone: 'success' } satisfies StatusDotProps;

export const warningStatusDot = { tone: 'warning' } satisfies StatusDotProps;

export const dangerStatusDot = { tone: 'danger' } satisfies StatusDotProps;

export const doneStatusDot = { tone: 'done' } satisfies StatusDotProps;

export const pulsingStatusDot = {
  tone: 'warning',
  size: 'sm',
  pulse: true,
} satisfies StatusDotProps;

export const progressStatusDot = {
  tone: 'success',
  progress: 0.6,
} satisfies StatusDotProps;

export const startedProgressStatusDot = {
  tone: 'warning',
  progress: 0,
} satisfies StatusDotProps;
