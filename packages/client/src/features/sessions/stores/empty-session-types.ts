import type {
  InitialConfigOption,
  SessionNewInput,
  SessionNewOutput,
} from '@repo/contracts';
import type { ConnectionState } from '#features/connection';
import type { NewSessionOutcome } from '../types/new-session-attempt';

export type FirstPrompt = SessionNewInput['prompt'];

// What New Session asks of the Server and the screen.
export interface EmptySessionPorts {
  open: (input: SessionNewInput) => Promise<SessionNewOutput>;
  // New Session's own page becomes that Session's page in place: no new page, no animation. False when that page is gone, so nothing took the Session.
  handOff: (sessionId: string) => boolean;
  // Composer clears the kept Project draft before the Session page takes over.
  clearDraft: () => void;
  // The reader left before the hand-off: Composer forgets what was sent, unless it has been edited since.
  forgetSentDraft: () => void;
  // The Connection's state as it is now, which tells a dropped open from a failed one.
  connectionState: () => ConnectionState;
}

// A Feed that never shows the prompt hands the Session on after this long anyway.
export const promptShowTimeoutMs = 3_000;

// Send has waited this long for the Server to start the Session: New Session says it is still starting and offers to stop waiting.
export const startingSlowlyMs = 20_000;

export interface EmptySessionState extends NewSessionOutcome {
  pendingPrompt: boolean;
  // The Session the page reads options and the first prompt from, until it hands it on.
  openSessionId: string | undefined;
  // True while Send creates the Session.
  opening: boolean;
  // Send has waited past `startingSlowlyMs`; the reader may stop waiting and take the prompt back.
  startingSlowly: boolean;
  handedOff: boolean;
  // The choices have settled on a connected Server, so Send or the voice button can open the Session.
  canOpen: boolean;
}

const stateFields = [
  'attempt',
  'connectionError',
  'pendingPrompt',
  'openSessionId',
  'opening',
  'startingSlowly',
  'handedOff',
  'canOpen',
] as const satisfies readonly (keyof EmptySessionState)[];

export const sameEmptySessionState = (
  a: EmptySessionState,
  b: EmptySessionState,
): boolean => stateFields.every((field) => a[field] === b[field]);

export interface EmptySessionChoices {
  // The Session the choices describe, undefined until every choice has settled.
  input: SessionNewInput | undefined;
  connected: boolean;
}

export interface EmptySessionConfiguration {
  // The unsent choices applied before the first prompt, for either checkout.
  initial: InitialConfigOption[];
}
