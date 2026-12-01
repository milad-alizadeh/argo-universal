import type { ContextControlProps } from './context-control';

const contextSize = 200_000;

// A fixture stays plain data, so Compact does nothing here.
const compact = (): void => {};

// A window barely used: a short arc, still green.
export const smartZoneContext = {
  context: { used: 34_000, size: contextSize },
  disabled: false,
  wide: true,
} satisfies ContextControlProps;

// A window mostly used: the arc runs from green through yellow into orange, and Compact is offered.
export const dumbZoneContext = {
  context: { used: 170_000, size: contextSize, onCompact: compact },
  disabled: false,
  wide: true,
} satisfies ContextControlProps;

// A full window: the arc goes all the way round and ends in red.
export const fullContext = {
  context: { used: contextSize, size: contextSize, onCompact: compact },
  disabled: false,
  wide: true,
} satisfies ContextControlProps;

// A phone's control: the ring alone, as the button's own edge.
export const phoneContext = {
  ...dumbZoneContext,
  wide: false,
} satisfies ContextControlProps;

// An unused window draws no arc, on a phone as elsewhere: the button's edge is the plain track.
export const emptyPhoneContext = {
  context: { used: 0, size: contextSize },
  disabled: false,
  wide: false,
} satisfies ContextControlProps;
