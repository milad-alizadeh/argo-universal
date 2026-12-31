import type { TerminalRunCommandResult } from '@repo/contracts';
import type { CommandRun } from '../feed';
import type { RunCheckout, RunRequest, RunsInput } from './runs-input';
import type { ShellTerminals } from './shell-terminals';
import {
  TerminalCommandCapture,
  commandEcho,
  terminalCommandInput,
} from './terminal-command';

// Told the command's row as it stands, first while it runs and last when it ends.
export type CommandRowWriter = (sessionId: string, run: CommandRun) => void;

type CommandsInput = {
  now: () => number;
  createId: () => string;
  writeRow: CommandRowWriter;
};

/*
 * How often a running command's row is rewritten. Output arrives a line at a time, and every
 * rewrite is a Feed write, so the row follows the command closely without writing per line.
 */
const rowIntervalMs = 250;

type Command = {
  sessionId: string;
  checkout: RunCheckout;
  shellId: string;
  rowId: string;
  command: string;
  startedAt: number;
};

/*
 * A command a person pressed Play on in an Agent's message (ADR-0006). It is typed into the
 * Terminal they already have open on the Session's Checkout, so it runs in their own shell, with
 * their own environment and history; the Feed shows what it printed, as it shows an Agent's own
 * commands.
 */
export class TerminalCommands {
  /*
   * The commands each Terminal still owes, in the order they were pressed. One shell runs one
   * command at a time, and only its own output lies between its markers, so a second press waits
   * rather than reading the first command's output as its own.
   */
  private readonly queues = new Map<string, Promise<void>>();

  public constructor(
    private readonly shells: ShellTerminals,
    private readonly input: CommandsInput,
  ) {}

  public async run(
    sessionId: string,
    request: RunRequest,
    command: string,
  ): Promise<TerminalRunCommandResult> {
    const shellId = await this.terminalFor(sessionId, request);

    const entry: Command = {
      sessionId,
      checkout: request,
      shellId,
      rowId: this.input.createId(),
      command,
      startedAt: this.input.now(),
    };

    // The row stands from the press, so the Feed shows a waiting command as well as a running one.
    this.write(entry, { output: '' });
    this.queue(entry);

    return { shellId, rowId: entry.rowId };
  }

  // One Terminal is reused: pressing Play again types into the same shell, as a person would.
  private async terminalFor(
    sessionId: string,
    request: RunRequest,
  ): Promise<string> {
    const open = this.shells.reusable(request, sessionId);

    if (open) return open.id;

    const opened = await this.shells.open(request, sessionId);

    return opened.id;
  }

  private queue(entry: Command): void {
    const waiting = this.queues.get(entry.shellId) ?? Promise.resolve();
    const ran = waiting.then(() => this.typeAndRead(entry));

    this.queues.set(
      entry.shellId,
      ran.catch(() => {}),
    );
  }

  // Resolves when the command has ended, or when the Terminal it was typed into closed.
  private typeAndRead(entry: Command): Promise<void> {
    const capture = new TerminalCommandCapture(commandEcho(entry.command));
    const over = new AbortController();
    const ended = Promise.withResolvers<void>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const settle = (): void => {
      if (over.signal.aborted) return;

      over.abort();

      if (timer) clearTimeout(timer);

      void this.finish(entry, capture).finally(ended.resolve);
    };

    const stop = this.shells.listen(entry.checkout, entry.shellId, (data) => {
      capture.write(data);

      if (capture.done) {
        settle();

        return;
      }

      timer ??= setTimeout(() => {
        timer = undefined;
        void this.publish(entry, capture, over.signal);
      }, rowIntervalMs);
    });

    over.signal.addEventListener('abort', stop, { once: true });

    // A Terminal the person closed takes its commands with it; the row settles where it stopped.
    this.shells
      .closedSignal(entry.checkout, entry.shellId)
      .addEventListener('abort', settle, { once: true });

    this.shells.write(
      entry.checkout,
      entry.shellId,
      terminalCommandInput(entry.command),
    );

    return ended.promise;
  }

  // The command's last row, and the screen it was drawn on, which is done with.
  private async finish(
    entry: Command,
    capture: TerminalCommandCapture,
  ): Promise<void> {
    try {
      const output = await capture.text();

      this.write(entry, {
        output,
        exitCode: capture.exitCode,
        endedAt: this.input.now(),
      });
    } finally {
      await capture.dispose();
    }
  }

  /*
   * The row of a command still running. Reading the screen takes a turn of its own, so a read the
   * command outlived is dropped rather than written over the settled row.
   */
  private async publish(
    entry: Command,
    capture: TerminalCommandCapture,
    running: AbortSignal,
  ): Promise<void> {
    const output = await capture.text();

    if (running.aborted) return;

    this.write(entry, { output });
  }

  private write(entry: Command, read: Partial<CommandRun>): void {
    this.input.writeRow(entry.sessionId, {
      rowId: entry.rowId,
      command: entry.command,
      cwd: entry.checkout.checkoutPath,
      startedAt: entry.startedAt,
      output: '',
      ...read,
    });
  }
}

// A command a person presses runs in a Terminal and writes its own Feed row, when Sessions can write one.
export const terminalCommands = (
  shells: ShellTerminals,
  input: RunsInput,
): TerminalCommands =>
  new TerminalCommands(shells, {
    now: input.now,
    createId: input.createId,
    writeRow: (sessionId, run): void => input.writeCommandRow?.(sessionId, run),
  });
