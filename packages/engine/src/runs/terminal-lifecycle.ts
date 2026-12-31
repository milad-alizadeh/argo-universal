import type { ShellTerminal, TerminalRunCommandResult } from '@repo/contracts';
import type { RunLifecycle } from './run-lifecycle';
import type { RunCheckout } from './runs-input';
import type { ShellTerminals } from './shell-terminals';
import type { TerminalCommands } from './terminal-commands';
import type { TerminalSessions } from './terminal-sessions';

type ArchivedSessions = {
  sessionIds: readonly string[];
  checkout?: RunCheckout;
};

// What a Terminal's lifetime is driven through: its Checkout's Sessions, its shells and the commands typed into them.
export type TerminalParts = {
  shells: ShellTerminals;
  sessions: TerminalSessions;
  commands: TerminalCommands;
};

export class TerminalLifecycle {
  private readonly shells: ShellTerminals;
  private readonly sessions: TerminalSessions;
  private readonly commands: TerminalCommands;

  public constructor(
    private readonly runs: RunLifecycle,
    parts: TerminalParts,
  ) {
    this.shells = parts.shells;
    this.sessions = parts.sessions;
    this.commands = parts.commands;
  }

  public openShell(sessionId: string): Promise<ShellTerminal> {
    return this.shells.open(this.sessions.forStart(sessionId), sessionId);
  }

  // Runs a command the person pressed in the Feed, in the Terminal of the Session's Checkout.
  public runCommand(
    sessionId: string,
    command: string,
  ): Promise<TerminalRunCommandResult> {
    return this.commands.run(
      sessionId,
      this.sessions.forStart(sessionId),
      command,
    );
  }

  public closeShell(
    sessionId: string | undefined,
    shellId: string,
  ): Promise<void> {
    return this.shells.close(this.sessions.checkout(sessionId), shellId);
  }

  // A Session's shells end with it. A Checkout's Runs end only when the archived Session owned it.
  public async endArchived({
    sessionIds,
    checkout,
  }: ArchivedSessions): Promise<void> {
    await Promise.all([
      this.shells.closeOwners(new Set(sessionIds)),
      checkout && this.closeCheckout(checkout),
    ]);
  }

  public removeCheckout(
    checkout: RunCheckout,
    remove: () => Promise<void>,
  ): Promise<void> {
    return this.closeCheckout(checkout, remove);
  }

  private closeCheckout(
    checkout: RunCheckout,
    remove?: () => Promise<void>,
  ): Promise<void> {
    return this.runs.closeCheckout(
      checkout,
      () => this.shells.closeCheckout(checkout),
      remove,
    );
  }

  public async close(): Promise<void> {
    await Promise.all([this.runs.close(), this.shells.closeAll()]);
  }
}
