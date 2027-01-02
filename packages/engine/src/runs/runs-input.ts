import type { Database } from '@repo/db';
import type { CommandRun } from '../feed';
import type { WriterActorRef } from '../storage';
import type { TerminalSpawner } from './terminal';

// The Checkout a Run belongs to: Sessions on the same one see the same Runs.
export type RunCheckout = { projectId: string; checkoutPath: string };

// The Session that asks, named in a refusal when its Run holds a port someone else wants.
export type RunStarter = { id: string; title: string };

// A Run Configuration's Checkout, and the Session that asks for its Run.
export type RunRequest = RunCheckout & {
  starter?: RunStarter;
  manual?: boolean;
  automatic?: boolean;
  requireOpenSession?: () => void;
};

export type RunsInput = {
  database: Database;
  writer: WriterActorRef;
  home: string;
  spawn: TerminalSpawner;
  now: () => number;
  createId: () => string;
  // Whether nothing listens on a port; tests do not replace it.
  portFree?: (port: number) => Promise<boolean>;
  // Told after a person or an Agent stops a Run, alone or in a group; not when a Checkout or the Server closes.
  stopped?: (checkout: RunCheckout, name: string) => void;
  // Writes the Feed row of a command a person pressed Play on, first while it runs and last when it ends.
  writeCommandRow?: (sessionId: string, run: CommandRun) => void;
};
