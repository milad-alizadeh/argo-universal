import type { InitialConfigOption, SessionNewInput } from '@repo/contracts';
import type { Database } from '@repo/db';
import type { Checkout } from '@repo/git';
import type { SessionStarter } from './session-starter';

// Prompted creation carries the first Turn's id.
export type SessionCreationInput = SessionNewInput & {
  projectPath: string;
  turnId: string;
  startedBySessionId?: string;
  remoteStarterSessionId?: string;
  startedFrom?: SessionStarter | null;
  rememberCheckout?: boolean;
  // Keeps the Session with no first Prompt: a task Schedule's Session waits for its first occurrence (ADR-0067).
  keep?: boolean;
};

export type SessionInput = {
  database: Database;
  runtimeDirectory: string;
  sessionId: string;
} & (({ kind: 'new' } & SessionCreationInput) | { kind: 'existing' });

export type NewSessionInput = Extract<SessionInput, { kind: 'new' }>;

export interface SessionData {
  sessionId: string;
  projectId: string;
  agent: string;
  vendorSessionId: string | null;
  // The account directory the Agent session runs on, kept from its first opening so it never moves account (ADR-0080).
  accountHome: string | null;
  checkout: Checkout;
  // The branch the Checkout started from, which the Session's Changes compare against; null on a detached HEAD.
  checkoutBase: string | null;
  // Who started the Session, for the Devices its Agent is told about at every opening.
  startedFrom: SessionStarter | null;
  // The values the Agent connects with: the `session.new` choices, then whatever the Agent last reported.
  configValues: InitialConfigOption[];
  heldConfig: InitialConfigOption[];
  epoch: number;
  maxRevision: number;
  activityAt: number;
  nextPosition: number;
  // Whether closing keeps the Session; a New Session no prompt reached is discarded instead.
  kept: boolean;
  // The latest Turn, when it was interrupted and its Feed does not yet say output may be missing.
  undisclosedInterruptedTurnId: string | null;
}
